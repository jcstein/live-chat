import type { ChatMessage, Platform } from "@aggregator/shared";

type NormalizedInput = {
  platform: Platform;
  sourceId: string;
  author: string;
  body: string;
  timestamp?: string;
  badges?: string[];
  raw?: unknown;
  isReplay?: boolean;
};

export function normalizeMessage(input: NormalizedInput): ChatMessage {
  const timestamp = input.timestamp ?? new Date().toISOString();
  return {
    id: `${input.platform}-${input.sourceId}-${Date.parse(timestamp)}-${Math.random().toString(36).slice(2)}`,
    platform: input.platform,
    sourceId: input.sourceId,
    author: input.author,
    body: input.body,
    timestamp,
    badges: input.badges,
    raw: input.raw,
    isReplay: input.isReplay ?? false
  };
}

export function normalizeKickWebhook(payload: any, sourceId: string): ChatMessage {
  return normalizeMessage({
    platform: "kick",
    sourceId,
    author: payload?.sender?.username ?? payload?.author ?? "kick-user",
    body: payload?.content ?? payload?.message ?? "",
    raw: payload
  });
}
