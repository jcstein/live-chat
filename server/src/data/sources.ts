import type { Source } from "@aggregator/shared";

// Real channel map: Banks streams on Twitch (fazebanks) and posts on X (banks);
// Ansem streams on Kick (ansem) and posts on X (blknoiz06); Market Bubble is
// @marketbubble everywhere.
export const seedSources: Source[] = [
  {
    id: "twitch-banks",
    platform: "twitch",
    displayName: "Banks",
    handle: "fazebanks",
    channelId: "fazebanks",
    enabled: true,
    status: "replay",
    viewerCount: 18420,
    audience: { label: "viewers", value: 18420, kind: "live" },
    lastEventAt: null,
    mode: "replay"
  },
  {
    id: "x-banks",
    platform: "x",
    displayName: "Banks",
    handle: "banks",
    userId: "banks",
    enabled: true,
    status: "replay",
    viewerCount: null,
    audience: { label: "reach", value: 38600, kind: "cumulative" },
    lastEventAt: null,
    mode: "replay"
  },
  {
    id: "kick-ansem",
    platform: "kick",
    displayName: "Ansem",
    handle: "ansem",
    userId: "ansem",
    enabled: true,
    status: "replay",
    viewerCount: 6780,
    audience: { label: "viewers", value: 6780, kind: "live" },
    lastEventAt: null,
    mode: "replay"
  },
  {
    id: "x-ansem",
    platform: "x",
    displayName: "Ansem",
    handle: "blknoiz06",
    userId: "blknoiz06",
    enabled: true,
    status: "replay",
    viewerCount: null,
    audience: { label: "reach", value: 42700, kind: "cumulative" },
    lastEventAt: null,
    mode: "replay"
  },
  {
    id: "twitch-marketbubble",
    platform: "twitch",
    displayName: "Market Bubble",
    handle: "marketbubble",
    channelId: "marketbubble",
    enabled: true,
    status: "replay",
    viewerCount: 15780,
    audience: { label: "viewers", value: 15780, kind: "live" },
    lastEventAt: null,
    mode: "replay"
  },
  {
    id: "kick-marketbubble",
    platform: "kick",
    displayName: "Market Bubble",
    handle: "marketbubble",
    userId: "marketbubble",
    enabled: true,
    status: "replay",
    viewerCount: 13240,
    audience: { label: "viewers", value: 13240, kind: "live" },
    lastEventAt: null,
    mode: "replay"
  },
  {
    id: "x-marketbubble",
    platform: "x",
    displayName: "Market Bubble",
    handle: "marketbubble",
    userId: "marketbubble",
    enabled: true,
    status: "replay",
    viewerCount: null,
    audience: { label: "reach", value: 58400, kind: "cumulative" },
    lastEventAt: null,
    mode: "replay"
  }
];
