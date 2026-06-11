import type { Server } from "socket.io";
import type { ClientToServerEvents, Platform, ServerToClientEvents } from "@aggregator/shared";
import { normalizeMessage } from "../normalizers.js";
import { AggregatorStore } from "../store.js";

const replayLines = [
  ["twitch-banks", "chartwitch", "This unified view is already cleaner than my mod dashboard."],
  ["kick-marketbubble", "greenroommax", "Kick chat showing up with labels is huge."],
  ["x-marketbubble", "marketbubble", "Live challenge updates are flowing through the same feed."],
  ["twitch-marketbubble", "candlemage", "Viewer totals at the top make the stream race obvious."],
  ["kick-ansem", "solstreamer", "Need source filters for high speed launches."],
  ["x-banks", "banks", "Demo mode is clutch when API access gets weird."],
  ["twitch-marketbubble", "tickerwatch", "Market Bubble chat looks good in the tape."],
  ["kick-marketbubble", "latencyzero", "This would be perfect on a second monitor."],
  ["x-ansem", "blknoiz06", "Prediction-market chat needs one clean stream view."],
  ["twitch-banks", "modfocus", "Can see which platform is spiking without tab hopping."],
  ["x-marketbubble", "marketbubble", "$10k challenge entries are getting serious."],
  ["kick-ansem", "riskon", "The health panel makes replay vs live honest."],
  ["twitch-banks", "blockheight", "Filter to one creator during market panic."],
  ["x-banks", "banks", "Multiple creators, one real-time tape."],
  ["kick-ansem", "cliphunter", "Someone clip this UI."],
  ["twitch-marketbubble", "designops", "Chronological merge feels right."],
  ["kick-marketbubble", "greenroom", "Kick and Twitch numbers stay readable on stream."],
  ["x-ansem", "blknoiz06", "X reach belongs next to live viewers, not mixed into them."],
  ["x-marketbubble", "marketbubble", "Deadline is June 11. Build fast."]
] as const;

export function startReplayConnector(
  store: AggregatorStore,
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  replayPlatforms: Set<Platform> = new Set(["twitch", "kick", "x"])
) {
  if (replayPlatforms.size === 0) return () => undefined;
  let cursor = 0;

  const emitReplay = () => {
    const [sourceId, author, body] = replayLines[cursor % replayLines.length];
    cursor += 1;
    const source = store.getSource(sourceId);
    if (!source?.enabled || !replayPlatforms.has(source.platform)) return;

    const message = normalizeMessage({
      platform: source.platform,
      sourceId,
      author,
      body,
      isReplay: true
    });
    const updatedSource = store.addMessage(message);
    io.emit("message:new", message);
    if (updatedSource) io.emit("source:update", updatedSource);
  };

  for (let index = 0; index < 8; index += 1) emitReplay();
  io.emit("viewer:update", store.viewerSummary());

  const messageTimer = setInterval(emitReplay, 1300);
  const viewerTimer = setInterval(() => {
    for (const source of store.listSources()) {
      if (!source.enabled || source.viewerCount === null || !replayPlatforms.has(source.platform)) continue;
      const wobble = Math.round((Math.random() - 0.45) * 240);
      const next = Math.max(0, source.viewerCount + wobble);
      const updated = store.updateViewerCount(source.id, next);
      if (updated) io.emit("source:update", updated);
    }
    io.emit("viewer:update", store.viewerSummary());
  }, 5000);

  return () => {
    clearInterval(messageTimer);
    clearInterval(viewerTimer);
  };
}
