import "dotenv/config";
import cors from "cors";
import express from "express";
import http from "node:http";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@aggregator/shared";
import { startReplayConnector } from "./connectors/replay.js";
import { startTwitchConnector } from "./connectors/twitch.js";
import { startXConnector } from "./connectors/x.js";
import { normalizeKickWebhook } from "./normalizers.js";
import { AggregatorStore } from "./store.js";
import { startViewerPolling } from "./viewers.js";

const port = Number(process.env.PORT ?? 4100);
const origin = process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(",") : true;
const app = express();
const server = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: { origin }
});
const store = new AggregatorStore();

app.use(cors({ origin }));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_request, response) => {
  response.json({ ok: true, snapshot: store.snapshot() });
});

app.post("/webhooks/kick/:sourceId", (request, response) => {
  const source = store.getSource(request.params.sourceId);
  if (!source || source.platform !== "kick") {
    response.status(404).json({ error: "Unknown Kick source" });
    return;
  }
  const message = normalizeKickWebhook(request.body, source.id);
  const updatedSource = store.addMessage(message);
  io.emit("message:new", message);
  if (updatedSource) io.emit("source:update", updatedSource);
  response.status(202).json({ ok: true });
});

io.on("connection", (socket) => {
  socket.emit("snapshot", store.snapshot());
  socket.on("source:toggle", ({ sourceId, enabled }) => {
    const updated = store.updateSourceStatus(sourceId, { enabled });
    if (updated) io.emit("source:update", updated);
    io.emit("viewer:update", store.viewerSummary());
  });
});

const stops = [
  startReplayConnector(store, io),
  startTwitchConnector(store, io),
  startXConnector(store, io),
  startViewerPolling(store, io)
];

process.on("SIGINT", () => {
  for (const stop of stops) stop();
  server.close(() => process.exit(0));
});

server.listen(port, () => {
  console.log(`Aggregator server listening on http://localhost:${port}`);
});
