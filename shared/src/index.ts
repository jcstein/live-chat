export type Platform = "twitch" | "kick" | "x";
export type SourceStatus = "setup" | "connecting" | "live" | "replay" | "degraded" | "offline" | "error";
export type ConnectorMode = "live" | "mock" | "replay" | "setup";

export type AudienceMetric = {
  label: "viewers" | "reach";
  value: number | null;
  kind: "live" | "cumulative";
};

export type Source = {
  id: string;
  platform: Platform;
  displayName: string;
  handle: string;
  channelId?: string;
  userId?: string;
  enabled: boolean;
  status: SourceStatus;
  viewerCount: number | null;
  audience?: AudienceMetric;
  lastEventAt: string | null;
  mode: ConnectorMode;
};

export type ChatMessage = {
  id: string;
  platform: Platform;
  sourceId: string;
  author: string;
  body: string;
  timestamp: string;
  badges?: string[];
  raw?: unknown;
  isReplay: boolean;
};

export type ConnectorHealth = {
  id: string;
  platform: Platform;
  label: string;
  status: SourceStatus;
  mode: ConnectorMode;
  detail: string;
  lastEventAt: string | null;
};

export type ViewerSummary = {
  totalKnown: number;
  byPlatform: Record<Platform, number>;
  updatedAt: string;
};

export type ServerSnapshot = {
  sources: Source[];
  messages: ChatMessage[];
  health: ConnectorHealth[];
  viewers: ViewerSummary;
};

export type ServerToClientEvents = {
  snapshot: (snapshot: ServerSnapshot) => void;
  "message:new": (message: ChatMessage) => void;
  "source:update": (source: Source) => void;
  "viewer:update": (summary: ViewerSummary) => void;
  "connector:update": (health: ConnectorHealth) => void;
  "connector:error": (error: { connector: string; message: string }) => void;
};

export type ClientToServerEvents = {
  "source:toggle": (payload: { sourceId: string; enabled: boolean }) => void;
};
