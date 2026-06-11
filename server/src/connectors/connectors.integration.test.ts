import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMockPlatforms, type MockPlatforms } from "@aggregator/mock-platforms";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import http from "node:http";
import type { ChatMessage } from "@aggregator/shared";
import { normalizeKickWebhook } from "../normalizers.js";
import { AggregatorStore } from "../store.js";
import { kickRuntime, startKickConnector, verifyKickSignature } from "./kick.js";
import { startTwitchConnector } from "./twitch.js";
import { startXConnector } from "./x.js";

type EmittedEvent = { event: string; payload: unknown };

function fakeIo(events: EmittedEvent[]) {
  return { emit: (event: string, payload: unknown) => events.push({ event, payload }) } as never;
}

function waitForMessage(events: EmittedEvent[], platform: string, timeoutMs = 10_000): Promise<ChatMessage> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = setInterval(() => {
      const found = events.find(
        (entry) => entry.event === "message:new" && (entry.payload as ChatMessage).platform === platform
      );
      if (found) {
        clearInterval(poll);
        resolve(found.payload as ChatMessage);
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(poll);
        reject(new Error(`No ${platform} message within ${timeoutMs}ms`));
      }
    }, 100);
  });
}

describe("connectors against mock platform APIs", () => {
  let mock: MockPlatforms;
  let base: string;

  beforeAll(async () => {
    mock = await createMockPlatforms({ port: 0 });
    base = `http://localhost:${mock.port}`;
  });

  afterAll(async () => {
    await mock?.close();
  });

  it("receives Twitch chat over IRC and viewer counts from Helix", async () => {
    const store = new AggregatorStore();
    const events: EmittedEvent[] = [];
    const stop = startTwitchConnector(store, fakeIo(events), {
      mode: "mock",
      ircUrl: `ws://localhost:${mock.port}/twitch/irc`,
      apiBase: `${base}/helix`,
      authBase: `${base}/oauth2`,
      clientId: "",
      clientSecret: "",
      viewerPollMs: 500
    });
    try {
      const message = await waitForMessage(events, "twitch");
      expect(message.sourceId).toMatch(/^twitch-/);
      expect(message.body.length).toBeGreaterThan(0);
      await new Promise((resolve) => setTimeout(resolve, 700));
      const banks = store.getSource("twitch-banks");
      expect(typeof banks?.viewerCount).toBe("number");
    } finally {
      stop();
    }
  });

  it("receives X posts from the filtered stream and reach from users lookup", async () => {
    const store = new AggregatorStore();
    const events: EmittedEvent[] = [];
    const stop = startXConnector(store, fakeIo(events), {
      mode: "mock",
      apiBase: `${base}/x`,
      bearerToken: "",
      reachPollMs: 500
    });
    try {
      const message = await waitForMessage(events, "x");
      expect(message.sourceId).toMatch(/^x-/);
      expect(message.author.toLowerCase()).not.toBe(store.getSource(message.sourceId)?.handle.toLowerCase());
      await new Promise((resolve) => setTimeout(resolve, 700));
      const reach = store.getSource(message.sourceId)?.audience?.value;
      expect(typeof reach).toBe("number");
    } finally {
      stop();
    }
  }, 15_000);

  it("receives signed Kick webhooks and viewer counts", async () => {
    const store = new AggregatorStore();
    const events: EmittedEvent[] = [];
    const callbackServer = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      request.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        if (!verifyKickSignature(body, request.headers)) {
          response.writeHead(401).end();
          return;
        }
        const payload = JSON.parse(body);
        const sourceId = `kick-${String(payload.broadcaster.user_id).toLowerCase()}`;
        const message = normalizeKickWebhook(payload, sourceId);
        store.addMessage(message);
        events.push({ event: "message:new", payload: message });
        response.writeHead(202).end();
      });
    });
    await new Promise<void>((resolve) => callbackServer.listen(0, "127.0.0.1", resolve));
    const address = callbackServer.address();
    const callbackPort = typeof address === "object" && address ? address.port : 0;
    const stop = startKickConnector(store, fakeIo(events), {
      mode: "mock",
      apiBase: `${base}/kick/public/v1`,
      accessToken: "",
      webhookUrl: `http://127.0.0.1:${callbackPort}`,
      viewerPollMs: 500
    });
    try {
      const message = await waitForMessage(events, "kick");
      expect(message.sourceId).toMatch(/^kick-/);
      expect(message.body.length).toBeGreaterThan(0);
      expect(typeof store.getSource(message.sourceId)?.viewerCount).toBe("number");
    } finally {
      stop();
      await new Promise<void>((resolve) => {
        callbackServer.close(() => resolve());
        callbackServer.closeAllConnections();
      });
    }
  }, 15_000);

  it("verifies Kick webhook Ed25519 signatures", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    kickRuntime.publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const body = JSON.stringify({ broadcaster: { user_id: "banks" }, sender: { username: "tester" }, content: "hi" });
    const messageId = randomUUID();
    const timestamp = new Date().toISOString();
    const signature = sign(null, Buffer.from(`${messageId}.${timestamp}.${body}`), privateKey).toString("base64");
    const headers = {
      "kick-event-message-id": messageId,
      "kick-event-message-timestamp": timestamp,
      "kick-event-signature": signature
    };
    expect(verifyKickSignature(body, headers)).toBe(true);
    expect(verifyKickSignature(`${body} tampered`, headers)).toBe(false);
    kickRuntime.publicKeyPem = null;
    expect(verifyKickSignature(body, headers)).toBe(false);
  });
});
