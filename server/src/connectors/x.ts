import type { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@aggregator/shared";
import { AggregatorStore } from "../store.js";

export function startXConnector(_store: AggregatorStore, _io: Server<ClientToServerEvents, ServerToClientEvents>) {
  // Optional X filtered-stream support belongs here when API access is available.
  return () => undefined;
}
