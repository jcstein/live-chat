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

const TWITCH_PRIVMSG = /^(?:@\S+ )?:(\S+?)!\S+ PRIVMSG #(\S+) :(.*)$/;

export function parseTwitchIrcLine(line: string): { author: string; channel: string; body: string } | null {
  const match = TWITCH_PRIVMSG.exec(line.trim());
  if (!match) return null;
  return { author: match[1], channel: match[2].toLowerCase(), body: match[3] };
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
