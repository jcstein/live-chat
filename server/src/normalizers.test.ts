import { describe, expect, it } from "vitest";
import { normalizeKickWebhook, normalizeMessage } from "./normalizers.js";

describe("normalizers", () => {
  it("normalizes replay messages", () => {
    const message = normalizeMessage({
      platform: "twitch",
      sourceId: "twitch-banks",
      author: "chat",
      body: "hello",
      isReplay: true
    });
    expect(message.platform).toBe("twitch");
    expect(message.sourceId).toBe("twitch-banks");
    expect(message.isReplay).toBe(true);
  });

  it("normalizes Kick webhooks", () => {
    const message = normalizeKickWebhook({ sender: { username: "josh" }, content: "yo" }, "kick-banks");
    expect(message.author).toBe("josh");
    expect(message.body).toBe("yo");
    expect(message.platform).toBe("kick");
  });
});
