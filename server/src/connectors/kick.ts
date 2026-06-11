import { verify as cryptoVerify } from "node:crypto";
import type { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents, SourceStatus } from "@aggregator/shared";
import { platformConfig, type KickConfig } from "../config.js";
import { AggregatorStore } from "../store.js";

type Io = Server<ClientToServerEvents, ServerToClientEvents>;

/** Populated at startup from GET /public-key; webhooks are rejected until it arrives. */
export const kickRuntime: { publicKeyPem: string | null } = { publicKeyPem: null };

export function verifyKickSignature(rawBody: string, headers: Record<string, string | string[] | undefined>) {
  if (!kickRuntime.publicKeyPem) return false;
  const messageId = headers["kick-event-message-id"];
  const timestamp = headers["kick-event-message-timestamp"];
  const signature = headers["kick-event-signature"];
  if (typeof messageId !== "string" || typeof timestamp !== "string" || typeof signature !== "string") return false;
  try {
    return cryptoVerify(
      null,
      Buffer.from(`${messageId}.${timestamp}.${rawBody}`),
      kickRuntime.publicKeyPem,
      Buffer.from(signature, "base64")
    );
  } catch {
    return false;
  }
}

export function startKickConnector(store: AggregatorStore, io: Io, config: KickConfig = platformConfig.kick) {
  if (config.mode === "replay") return () => undefined;

  const sources = store.listSources().filter((s) => s.platform === "kick");
  if (sources.length === 0) return () => undefined;
  const sourceIds = sources.map((s) => s.id);
  const broadcasterIds = sources.map((s) => (s.userId ?? s.handle).toLowerCase());

  const report = (status: SourceStatus, detail: string) => {
    for (const id of sourceIds) {
      const source = store.updateSourceStatus(id, { status });
      if (source) io.emit("source:update", source);
      const health = store.setHealth(id, { status, detail, mode: config.mode });
      if (health) io.emit("connector:update", health);
    }
  };

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.accessToken) headers.Authorization = `Bearer ${config.accessToken}`;

  let stopped = false;
  let bootstrapTimer: NodeJS.Timeout | undefined;

  const bootstrap = async () => {
    try {
      const keyResponse = await fetch(`${config.apiBase}/public-key`, { headers });
      if (keyResponse.ok) {
        kickRuntime.publicKeyPem = ((await keyResponse.json()) as { data?: { public_key?: string } }).data?.public_key ?? null;
      }
      const subscribeResponse = await fetch(`${config.apiBase}/events/subscriptions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          events: [{ name: "chat.message.sent", version: 1 }],
          broadcaster_user_ids: broadcasterIds,
          webhook_url: config.webhookUrl
        })
      });
      if (!subscribeResponse.ok) throw new Error(`subscription responded ${subscribeResponse.status}`);
      report("live", `Kick webhooks subscribed (${config.mode}).`);
    } catch (error) {
      if (stopped) return;
      report("degraded", `Kick subscription failed (${(error as Error).message}); retrying.`);
      bootstrapTimer = setTimeout(bootstrap, 3000);
    }
  };
  void bootstrap();

  const pollViewers = async () => {
    try {
      const params = broadcasterIds.map((id) => `broadcaster_user_id=${encodeURIComponent(id)}`).join("&");
      const response = await fetch(`${config.apiBase}/livestreams?${params}`, { headers });
      if (!response.ok) throw new Error(`livestreams responded ${response.status}`);
      const body = (await response.json()) as { data?: { broadcaster_user_id: string | number; viewer_count: number }[] };
      const live = new Map((body.data ?? []).map((stream) => [String(stream.broadcaster_user_id).toLowerCase(), stream.viewer_count]));
      for (const source of sources) {
        const updated = store.updateViewerCount(source.id, live.get((source.userId ?? source.handle).toLowerCase()) ?? null);
        if (updated) io.emit("source:update", updated);
      }
      io.emit("viewer:update", store.viewerSummary());
    } catch (error) {
      report("degraded", `Kick viewer polling failed: ${(error as Error).message}`);
    }
  };
  void pollViewers();
  const viewerTimer = setInterval(pollViewers, config.viewerPollMs);

  return () => {
    stopped = true;
    clearTimeout(bootstrapTimer);
    clearInterval(viewerTimer);
  };
}
