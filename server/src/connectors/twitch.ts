import type { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents, SourceStatus } from "@aggregator/shared";
import { platformConfig, type TwitchConfig } from "../config.js";
import { normalizeMessage, parseTwitchIrcLine } from "../normalizers.js";
import { AggregatorStore } from "../store.js";

type Io = Server<ClientToServerEvents, ServerToClientEvents>;

export function startTwitchConnector(store: AggregatorStore, io: Io, config: TwitchConfig = platformConfig.twitch) {
  if (config.mode === "replay") return () => undefined;

  const sourceIds = store.listSources().filter((s) => s.platform === "twitch").map((s) => s.id);
  const byChannel = new Map(
    store.listSources()
      .filter((s) => s.platform === "twitch")
      .map((s) => [(s.channelId ?? s.handle).toLowerCase(), s.id])
  );
  if (byChannel.size === 0) return () => undefined;

  let socket: WebSocket | null = null;
  let stopped = false;
  let reconnectTimer: NodeJS.Timeout | undefined;

  const report = (status: SourceStatus, detail: string) => {
    for (const id of sourceIds) {
      const source = store.updateSourceStatus(id, { status });
      if (source) io.emit("source:update", source);
      const health = store.setHealth(id, { status, detail, mode: config.mode });
      if (health) io.emit("connector:update", health);
    }
  };

  const connect = () => {
    if (stopped) return;
    socket = new WebSocket(config.ircUrl);
    socket.addEventListener("open", () => {
      socket?.send(`NICK justinfan${Math.floor(10_000 + Math.random() * 80_000)}`);
      socket?.send(`JOIN ${[...byChannel.keys()].map((channel) => `#${channel}`).join(",")}`);
      report("live", `Twitch IRC connected (${config.mode}).`);
    });
    socket.addEventListener("message", (event) => {
      const text = typeof event.data === "string" ? event.data : String(event.data);
      for (const line of text.split("\r\n")) {
        if (!line) continue;
        if (line.startsWith("PING")) {
          socket?.send(line.replace("PING", "PONG"));
          continue;
        }
        const parsed = parseTwitchIrcLine(line);
        if (!parsed) continue;
        const sourceId = byChannel.get(parsed.channel);
        if (!sourceId || !store.getSource(sourceId)?.enabled) continue;
        const message = normalizeMessage({ platform: "twitch", sourceId, author: parsed.author, body: parsed.body });
        const source = store.addMessage(message);
        io.emit("message:new", message);
        if (source) io.emit("source:update", source);
      }
    });
    socket.addEventListener("close", () => {
      if (stopped) return;
      report("degraded", "Twitch IRC disconnected; reconnecting.");
      reconnectTimer = setTimeout(connect, 3000);
    });
    socket.addEventListener("error", () => socket?.close());
  };
  connect();

  let token: string | null = null;
  const pollViewers = async () => {
    try {
      if (config.mode === "live" && !token && config.clientId && config.clientSecret) {
        const response = await fetch(`${config.authBase}/token`, {
          method: "POST",
          body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, grant_type: "client_credentials" })
        });
        token = ((await response.json()) as { access_token?: string }).access_token ?? null;
      }
      const params = [...byChannel.keys()].map((channel) => `user_login=${encodeURIComponent(channel)}`).join("&");
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (config.clientId) headers["Client-Id"] = config.clientId;
      const response = await fetch(`${config.apiBase}/streams?${params}`, { headers });
      if (!response.ok) throw new Error(`Helix responded ${response.status}`);
      const body = (await response.json()) as { data: { user_login: string; viewer_count: number }[] };
      const live = new Map(body.data.map((stream) => [stream.user_login.toLowerCase(), stream.viewer_count]));
      for (const [channel, sourceId] of byChannel) {
        const source = store.updateViewerCount(sourceId, live.get(channel) ?? null);
        if (source) io.emit("source:update", source);
      }
      io.emit("viewer:update", store.viewerSummary());
    } catch (error) {
      report("degraded", `Twitch viewer polling failed: ${(error as Error).message}`);
    }
  };
  void pollViewers();
  const viewerTimer = setInterval(pollViewers, config.viewerPollMs);

  return () => {
    stopped = true;
    clearTimeout(reconnectTimer);
    clearInterval(viewerTimer);
    socket?.close();
  };
}
