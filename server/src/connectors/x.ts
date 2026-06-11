import type { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents, SourceStatus } from "@aggregator/shared";
import { platformConfig, type XConfig } from "../config.js";
import { normalizeMessage } from "../normalizers.js";
import { AggregatorStore } from "../store.js";

type Io = Server<ClientToServerEvents, ServerToClientEvents>;

type StreamedPost = {
  data?: { id: string; text: string; author_id?: string };
  includes?: { users?: { id: string; username: string }[] };
  matching_rules?: { id: string; tag?: string }[];
};

export function startXConnector(store: AggregatorStore, io: Io, config: XConfig = platformConfig.x) {
  if (config.mode === "replay") return () => undefined;

  const sources = store.listSources().filter((s) => s.platform === "x");
  if (sources.length === 0) return () => undefined;
  const byHandle = new Map(sources.map((s) => [s.handle.toLowerCase(), s.id]));
  const sourceIds = sources.map((s) => s.id);
  const handles = sources.map((s) => s.handle);

  const report = (status: SourceStatus, detail: string) => {
    for (const id of sourceIds) {
      const source = store.updateSourceStatus(id, { status });
      if (source) io.emit("source:update", source);
      const health = store.setHealth(id, { status, detail, mode: config.mode });
      if (health) io.emit("connector:update", health);
    }
  };

  if (config.mode === "live" && !config.bearerToken) {
    report("setup", "X_BEARER_TOKEN missing; X connector idle.");
    return () => undefined;
  }

  let stopped = false;
  let retryTimer: NodeJS.Timeout | undefined;
  let abort: AbortController | null = null;

  const headers: Record<string, string> = config.bearerToken ? { Authorization: `Bearer ${config.bearerToken}` } : {};

  const handlePost = (post: StreamedPost) => {
    const username = post.includes?.users?.[0]?.username;
    const text = post.data?.text;
    if (!username || !text) return;
    const ruleTag = post.matching_rules?.find((rule) => rule.tag)?.tag?.toLowerCase();
    const sourceId = (ruleTag ? byHandle.get(ruleTag) : undefined) ?? byHandle.get(username.toLowerCase());
    if (!sourceId || !store.getSource(sourceId)?.enabled) return;
    const message = normalizeMessage({ platform: "x", sourceId, author: username, body: text });
    const source = store.addMessage(message);
    io.emit("message:new", message);
    if (source) io.emit("source:update", source);
  };

  const consumeStream = async () => {
    abort = new AbortController();
    try {
      const response = await fetch(`${config.apiBase}/2/tweets/search/stream?expansions=author_id&user.fields=username`, {
        headers,
        signal: abort.signal
      });
      if (!response.ok || !response.body) throw new Error(`stream responded ${response.status}`);
      report("live", `X stream connected (${config.mode}).`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline = buffer.indexOf("\n");
        while (newline >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (line) {
            try {
              handlePost(JSON.parse(line) as StreamedPost);
            } catch {
              // Ignore keep-alive fragments and partial lines.
            }
          }
          newline = buffer.indexOf("\n");
        }
      }
      throw new Error("stream ended");
    } catch (error) {
      if (stopped) return;
      report("degraded", `X stream dropped (${(error as Error).message}); reconnecting.`);
      retryTimer = setTimeout(consumeStream, 4000);
    }
  };
  void consumeStream();

  const pollReach = async () => {
    try {
      const response = await fetch(
        `${config.apiBase}/2/users/by?usernames=${encodeURIComponent(handles.join(","))}&user.fields=public_metrics`,
        { headers }
      );
      if (!response.ok) throw new Error(`users lookup responded ${response.status}`);
      const body = (await response.json()) as { data?: { username: string; public_metrics?: { followers_count?: number } }[] };
      for (const user of body.data ?? []) {
        const sourceId = byHandle.get(user.username.toLowerCase());
        const reach = user.public_metrics?.followers_count;
        if (!sourceId || typeof reach !== "number") continue;
        const source = store.updateAudience(sourceId, reach);
        if (source) io.emit("source:update", source);
      }
    } catch {
      // Reach is cosmetic; the stream owns connector status.
    }
  };
  void pollReach();
  const reachTimer = setInterval(pollReach, config.reachPollMs);

  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    clearInterval(reachTimer);
    abort?.abort();
  };
}
