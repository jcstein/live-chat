import "dotenv/config";
import cors from "cors";
import express from "express";
import { existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import type { ClientToServerEvents, Platform, ServerToClientEvents } from "@aggregator/shared";
import { platformConfig } from "./config.js";
import { startKickConnector, verifyKickSignature } from "./connectors/kick.js";
import { startReplayConnector } from "./connectors/replay.js";
import { startTwitchConnector } from "./connectors/twitch.js";
import { startXConnector } from "./connectors/x.js";
import { normalizeKickWebhook } from "./normalizers.js";
import { AggregatorStore } from "./store.js";

const port = Number(process.env.PORT ?? 4100);
const origin = process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(",") : true;
const app = express();
const server = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: { origin }
});
const store = new AggregatorStore();

// Reflect each platform's configured mode (replay | mock | live) on its sources.
const modeDetail = {
  replay: "Replay feed active (no external APIs).",
  mock: "Connecting to local mock platform APIs.",
  live: "Connecting to live platform APIs."
} as const;
for (const source of store.listSources()) {
  const mode = platformConfig[source.platform].mode;
  store.updateSourceStatus(source.id, { mode, status: mode === "replay" ? "replay" : "connecting" });
  store.setHealth(source.id, { mode, status: mode === "replay" ? "replay" : "connecting", detail: modeDetail[mode] });
}

app.use(cors({ origin }));
app.use(
  express.json({
    limit: "1mb",
    verify: (request, _response, buffer) => {
      (request as { rawBody?: string }).rawBody = buffer.toString("utf8");
    }
  })
);

app.get("/health", (_request, response) => {
  response.json({ ok: true, snapshot: store.snapshot() });
});

// Kick delivers all chat.message.sent events to one URL; the broadcaster is in the payload.
app.post("/webhooks/kick", (request, response) => {
  const rawBody = (request as { rawBody?: string }).rawBody ?? "";
  if (!verifyKickSignature(rawBody, request.headers)) {
    response.status(401).json({ error: "Invalid Kick signature" });
    return;
  }
  const broadcaster = String(
    request.body?.broadcaster?.user_id ?? request.body?.broadcaster?.channel_slug ?? ""
  ).toLowerCase();
  const source = store
    .listSources()
    .find((s) => s.platform === "kick" && (s.userId ?? s.handle).toLowerCase() === broadcaster);
  if (!source) {
    response.status(404).json({ error: "Unknown Kick broadcaster" });
    return;
  }
  const message = normalizeKickWebhook(request.body, source.id);
  const updatedSource = store.addMessage(message);
  io.emit("message:new", message);
  if (updatedSource) io.emit("source:update", updatedSource);
  response.status(202).json({ ok: true });
});

const serverDist = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(serverDist, "../../client/dist");
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (_request, response) => response.sendFile(path.join(clientDist, "index.html")));
}

io.on("connection", (socket) => {
  socket.emit("snapshot", store.snapshot());
  socket.on("source:toggle", ({ sourceId, enabled }) => {
    const updated = store.updateSourceStatus(sourceId, { enabled });
    if (updated) io.emit("source:update", updated);
    io.emit("viewer:update", store.viewerSummary());
  });
});

const replayPlatforms = new Set<Platform>(
  (Object.keys(platformConfig) as Platform[]).filter((platform) => platformConfig[platform].mode === "replay")
);

const stops = [
  startReplayConnector(store, io, replayPlatforms),
  startTwitchConnector(store, io),
  startKickConnector(store, io),
  startXConnector(store, io)
];

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const stop of stops) stop();
  server.close(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.listen(port, () => {
  const modes = (Object.keys(platformConfig) as Platform[]).map((p) => `${p}=${platformConfig[p].mode}`).join(" ");
  console.log(`Aggregator server listening on http://localhost:${port} (${modes})`);
});
