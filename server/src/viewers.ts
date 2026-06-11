import type { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@aggregator/shared";
import { AggregatorStore } from "./store.js";

export function startViewerPolling(_store: AggregatorStore, _io: Server<ClientToServerEvents, ServerToClientEvents>) {
  // Real Twitch/Kick polling is connector-specific; replay mode updates inside replay.ts.
  return () => undefined;
}
