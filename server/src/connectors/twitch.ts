import type { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@aggregator/shared";
import { AggregatorStore } from "../store.js";

export function startTwitchConnector(_store: AggregatorStore, _io: Server<ClientToServerEvents, ServerToClientEvents>) {
  // Live Twitch IRC + Helix polling can be enabled here when credentials are present.
  return () => undefined;
}
