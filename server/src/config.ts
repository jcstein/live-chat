export type PlatformMode = "replay" | "mock" | "live";

const MODES: PlatformMode[] = ["replay", "mock", "live"];

function resolveMode(value: string | undefined, fallback: PlatformMode): PlatformMode {
  return MODES.includes(value as PlatformMode) ? (value as PlatformMode) : fallback;
}

const defaultMode = resolveMode(process.env.DATA_MODE, "mock");
const mockBase = process.env.MOCK_PLATFORMS_URL ?? "http://localhost:4200";
const mockWsBase = mockBase.replace(/^http/, "ws");
const aggregatorBase = process.env.AGGREGATOR_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4100}`;

const twitchMode = resolveMode(process.env.TWITCH_MODE, defaultMode);
const kickMode = resolveMode(process.env.KICK_MODE, defaultMode);
const xMode = resolveMode(process.env.X_MODE, defaultMode);

export type TwitchConfig = typeof platformConfig.twitch;
export type KickConfig = typeof platformConfig.kick;
export type XConfig = typeof platformConfig.x;

export const platformConfig = {
  twitch: {
    mode: twitchMode,
    ircUrl: process.env.TWITCH_IRC_URL ?? (twitchMode === "live" ? "wss://irc-ws.chat.twitch.tv:443" : `${mockWsBase}/twitch/irc`),
    apiBase: process.env.TWITCH_API_BASE ?? (twitchMode === "live" ? "https://api.twitch.tv/helix" : `${mockBase}/helix`),
    authBase: process.env.TWITCH_AUTH_BASE ?? (twitchMode === "live" ? "https://id.twitch.tv/oauth2" : `${mockBase}/oauth2`),
    clientId: process.env.TWITCH_CLIENT_ID ?? "",
    clientSecret: process.env.TWITCH_CLIENT_SECRET ?? "",
    viewerPollMs: twitchMode === "live" ? 20_000 : 5_000
  },
  kick: {
    mode: kickMode,
    apiBase: process.env.KICK_API_BASE ?? (kickMode === "live" ? "https://api.kick.com/public/v1" : `${mockBase}/kick/public/v1`),
    accessToken: process.env.KICK_ACCESS_TOKEN ?? "",
    webhookUrl: `${aggregatorBase}/webhooks/kick`,
    viewerPollMs: kickMode === "live" ? 20_000 : 5_000
  },
  x: {
    mode: xMode,
    apiBase: process.env.X_API_BASE ?? (xMode === "live" ? "https://api.x.com" : `${mockBase}/x`),
    bearerToken: process.env.X_BEARER_TOKEN ?? "",
    reachPollMs: xMode === "live" ? 60_000 : 6_000
  }
};
