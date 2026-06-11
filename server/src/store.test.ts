import { describe, expect, it } from "vitest";
import { normalizeMessage } from "./normalizers.js";
import { AggregatorStore } from "./store.js";

describe("AggregatorStore", () => {
  it("starts with the 3 creator by 3 platform matrix", () => {
    const store = new AggregatorStore();
    expect(store.listSources()).toHaveLength(9);
    expect([...new Set(store.listSources().map((source) => source.displayName))]).toEqual(["Banks", "Ansem", "Market Bubble"]);
  });

  it("keeps X reach out of live viewer totals", () => {
    const store = new AggregatorStore();
    const summary = store.viewerSummary();
    expect(summary.byPlatform.x).toBe(0);
    expect(summary.totalKnown).toBe(summary.byPlatform.twitch + summary.byPlatform.kick);
  });

  it("updates source status when messages arrive", () => {
    const store = new AggregatorStore();
    const message = normalizeMessage({
      platform: "x",
      sourceId: "x-banks",
      author: "Banks",
      body: "live tape",
      isReplay: true
    });
    const source = store.addMessage(message);
    expect(source?.lastEventAt).toBe(message.timestamp);
  });
});
