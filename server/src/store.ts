import type { ChatMessage, ConnectorHealth, Platform, ServerSnapshot, Source, ViewerSummary } from "@aggregator/shared";
import { seedSources } from "./data/sources.js";

export class AggregatorStore {
  private sources = new Map<string, Source>();
  private health = new Map<string, ConnectorHealth>();
  private messages: ChatMessage[] = [];

  constructor() {
    for (const source of seedSources) {
      this.sources.set(source.id, { ...source });
      this.health.set(source.id, {
        id: source.id,
        platform: source.platform,
        label: `${source.displayName} / ${source.platform}`,
        status: source.status,
        mode: source.mode,
        detail: "Replay feed active for judge-ready demo mode.",
        lastEventAt: null
      });
    }
  }

  getSource(id: string) {
    return this.sources.get(id);
  }

  listSources() {
    return [...this.sources.values()];
  }

  addMessage(message: ChatMessage) {
    this.messages.unshift(message);
    this.messages = this.messages.slice(0, 250);
    const source = this.sources.get(message.sourceId);
    if (!source) return undefined;
    const updated = { ...source, lastEventAt: message.timestamp, status: message.isReplay ? "replay" : "live" } as Source;
    this.sources.set(updated.id, updated);
    this.health.set(updated.id, {
      id: updated.id,
      platform: updated.platform,
      label: `${updated.displayName} / ${updated.platform}`,
      status: updated.status,
      mode: updated.mode,
      detail: message.isReplay ? "Replay message stream active." : "Receiving live events.",
      lastEventAt: message.timestamp
    });
    return updated;
  }

  setHealth(sourceId: string, patch: Partial<ConnectorHealth>) {
    const current = this.health.get(sourceId);
    if (!current) return undefined;
    const next = { ...current, ...patch };
    this.health.set(sourceId, next);
    return next;
  }

  updateAudience(sourceId: string, value: number | null) {
    const source = this.sources.get(sourceId);
    if (!source) return undefined;
    return this.updateSourceStatus(sourceId, {
      audience: source.audience ? { ...source.audience, value } : { label: "reach", value, kind: "cumulative" }
    });
  }

  updateSourceStatus(sourceId: string, patch: Partial<Source>) {
    const source = this.sources.get(sourceId);
    if (!source) return undefined;
    const next = { ...source, ...patch };
    this.sources.set(sourceId, next);
    return next;
  }

  updateViewerCount(sourceId: string, viewerCount: number | null) {
    const source = this.sources.get(sourceId);
    return this.updateSourceStatus(sourceId, {
      viewerCount,
      audience: source?.audience
        ? { ...source.audience, value: viewerCount }
        : viewerCount === null
          ? undefined
          : { label: "viewers", value: viewerCount, kind: "live" }
    });
  }

  viewerSummary(): ViewerSummary {
    const byPlatform: Record<Platform, number> = { twitch: 0, kick: 0, x: 0 };
    for (const source of this.sources.values()) {
      if (source.enabled && typeof source.viewerCount === "number") {
        byPlatform[source.platform] += source.viewerCount;
      }
    }
    return {
      totalKnown: byPlatform.twitch + byPlatform.kick,
      byPlatform,
      updatedAt: new Date().toISOString()
    };
  }

  snapshot(): ServerSnapshot {
    return {
      sources: this.listSources(),
      messages: [...this.messages],
      health: [...this.health.values()],
      viewers: this.viewerSummary()
    };
  }
}
