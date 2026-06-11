import { describe, expect, it } from "vitest";
import { normalizeKickWebhook, normalizeMessage, parseTwitchIrcLine } from "./normalizers.js";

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

  it("parses Twitch IRC PRIVMSG lines", () => {
    const parsed = parseTwitchIrcLine(":chartwitch!chartwitch@chartwitch.tmi.twitch.tv PRIVMSG #banks :nice candle");
    expect(parsed).toEqual({ author: "chartwitch", channel: "banks", body: "nice candle" });
    expect(parseTwitchIrcLine("@badge-info=;color=#FF0000 :mod!mod@mod.tmi.twitch.tv PRIVMSG #Ansem :tagged message")).toEqual({
      author: "mod",
      channel: "ansem",
      body: "tagged message"
    });
    expect(parseTwitchIrcLine("PING :tmi.twitch.tv")).toBeNull();
    expect(parseTwitchIrcLine(":tmi.twitch.tv 001 justinfan :Welcome")).toBeNull();
  });

  it("normalizes Kick webhooks", () => {
    const message = normalizeKickWebhook({ sender: { username: "josh" }, content: "yo" }, "kick-banks");
    expect(message.author).toBe("josh");
    expect(message.body).toBe("yo");
    expect(message.platform).toBe("kick");
  });
});
