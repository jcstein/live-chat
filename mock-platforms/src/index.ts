import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import http from "node:http";
import express from "express";
import { WebSocketServer } from "ws";

/**
 * Emulates the external platform APIs at the wire level so the aggregator's
 * real connectors can run against it unchanged:
 *  - Twitch Helix:  GET /helix/streams, POST /oauth2/token
 *  - Twitch IRC:    WebSocket at /twitch/irc (NICK/JOIN/PING/PRIVMSG)
 *  - Kick:          GET /kick/public/v1/livestreams, GET /kick/public/v1/public-key,
 *                   POST /kick/public/v1/events/subscriptions (then pushes signed
 *                   chat.message.sent webhooks to the aggregator)
 *  - X:             GET /x/2/tweets/search/stream (chunked JSON lines),
 *                   GET /x/2/users/by (public_metrics for reach)
 */

const channels = ["banks", "ansem", "marketbubble"] as const;
type Channel = (typeof channels)[number];

// Real channel map: Banks = Twitch fazebanks + X banks; Ansem = Kick ansem +
// X blknoiz06; Market Bubble = marketbubble on all three.
const twitchLogins: Partial<Record<Channel, string>> = { banks: "fazebanks", marketbubble: "marketbubble" };
const kickSlugs: Partial<Record<Channel, string>> = { ansem: "ansem", marketbubble: "marketbubble" };
const xHandles: Record<Channel, string> = { banks: "banks", ansem: "blknoiz06", marketbubble: "marketbubble" };

const channelByTwitchLogin = new Map(
  (Object.entries(twitchLogins) as [Channel, string][]).map(([channel, login]) => [login, channel])
);
const channelByKickSlug = new Map(
  (Object.entries(kickSlugs) as [Channel, string][]).map(([channel, slug]) => [slug, channel])
);

const chatters = ["chartwitch", "candlemage", "tickerwatch", "greenroommax", "solstreamer", "latencyzero", "blockheight", "riskon", "cliphunter", "modfocus"];

const chatLines = [
  "This pump is pure vibes, no fundamentals.",
  "Order book just got vacuumed lol",
  "Who else is watching all three streams at once?",
  "Prediction market says 73% and climbing.",
  "That candle was personal.",
  "Mods, clip the last 30 seconds.",
  "The spread on this thing is criminal.",
  "Buying the rumor, streaming the news.",
  "Chart looks like my heart rate watching this.",
  "Liquidity left the building.",
  "This is the most efficient market: three chats, one tape.",
  "Volume spike incoming, watch the tape."
];

const creatorLines: Record<Channel, string[]> = {
  banks: ["Locking in my position live on stream.", "Chat, what's the move here?", "We are NOT selling the bottom."],
  ansem: ["Market structure still intact, relax.", "This level holds or we re-evaluate.", "Watching the funding rates closely."],
  marketbubble: ["$10k challenge update dropping in 5.", "Leaderboard refresh coming up.", "Thursday 1PM PST, be there."]
};

const xPosts: Record<Channel, string[]> = {
  banks: ["The live tape experiment is working. Three platforms, one feed.", "Streaming the whole session today. Numbers don't lie."],
  ansem: ["Prediction markets are the best sentiment indicator we have.", "Watch the order flow, not the headlines."],
  marketbubble: ["Challenge deadline is June 11. Submissions are heating up.", "Live tape demo day. Twitch + Kick + X in one view."]
};

const xReplies = [
  "This is exactly why I keep the notifications on.",
  "That call aged well. What level are you watching next?",
  "The timeline is split on this one.",
  "Can you break down the position sizing?",
  "I was early, but at least I was not wrong.",
  "Prediction market moved right after this post.",
  "Watching the stream and the tape at the same time.",
  "The replies are more bullish than the chart."
];

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function drift(value: number, spread: number) {
  return Math.max(0, value + Math.round((Math.random() - 0.45) * spread));
}

export type MockPlatforms = { port: number; close: () => Promise<void> };

export function createMockPlatforms(options: { port?: number } = {}): Promise<MockPlatforms> {
  const app = express();
  app.use(express.json());

  const viewers: Record<"twitch" | "kick", Record<Channel, number>> = {
    twitch: { banks: 18420, ansem: 12440, marketbubble: 15780 },
    kick: { banks: 9210, ansem: 6780, marketbubble: 13240 }
  };
  const reach: Record<Channel, number> = { banks: 38600, ansem: 42700, marketbubble: 58400 };
  const timers: NodeJS.Timeout[] = [];

  const tick = setInterval(() => {
    for (const channel of channels) {
      viewers.twitch[channel] = drift(viewers.twitch[channel], 260);
      viewers.kick[channel] = drift(viewers.kick[channel], 180);
      reach[channel] += Math.floor(Math.random() * 90);
    }
  }, 4000);
  timers.push(tick);

  // --- Twitch Helix + OAuth ---
  app.post("/oauth2/token", (_request, response) => {
    response.json({ access_token: `mock-${randomUUID()}`, expires_in: 3600, token_type: "bearer" });
  });

  app.get("/helix/streams", (request, response) => {
    const logins = ([] as string[]).concat((request.query.user_login as string | string[]) ?? []);
    const data = logins
      .map((login) => login.toLowerCase())
      .flatMap((login) => {
        const channel = channelByTwitchLogin.get(login);
        if (!channel) return [];
        return [{
          id: `mock-${login}`,
          user_login: login,
          user_name: login,
          type: "live",
          viewer_count: viewers.twitch[channel],
          started_at: new Date(Date.now() - 3_600_000).toISOString()
        }];
      });
    response.json({ data });
  });

  // --- Kick public API + signed webhooks ---
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const kickSubscriptions = new Map<string, NodeJS.Timeout>();

  app.get("/kick/public/v1/public-key", (_request, response) => {
    response.json({ data: { public_key: publicKeyPem } });
  });

  app.get("/kick/public/v1/livestreams", (request, response) => {
    const ids = ([] as string[]).concat((request.query.broadcaster_user_id as string | string[]) ?? []);
    const data = ids
      .map((id) => id.toLowerCase())
      .flatMap((slug) => {
        const channel = channelByKickSlug.get(slug);
        if (!channel) return [];
        return [{ broadcaster_user_id: slug, slug, viewer_count: viewers.kick[channel], has_mature_content: false }];
      });
    response.json({ data });
  });

  app.post("/kick/public/v1/events/subscriptions", (request, response) => {
    const webhookUrl: string | undefined = request.body?.webhook_url;
    const ids: string[] = ([] as string[]).concat(request.body?.broadcaster_user_ids ?? request.body?.broadcaster_user_id ?? []);
    if (!webhookUrl || ids.length === 0) {
      response.status(400).json({ error: "webhook_url and broadcaster_user_ids required" });
      return;
    }
    for (const id of ids) {
      const slug = id.toLowerCase();
      const channel = channelByKickSlug.get(slug);
      if (!channel) continue;
      clearInterval(kickSubscriptions.get(slug));
      const timer = setInterval(async () => {
        const fromCreator = Math.random() < 0.2;
        const payload = JSON.stringify({
          message_id: randomUUID(),
          broadcaster: { user_id: slug, username: slug, channel_slug: slug },
          sender: fromCreator ? { user_id: slug, username: slug } : { user_id: pick(chatters), username: pick(chatters) },
          content: fromCreator ? pick(creatorLines[channel]) : pick(chatLines)
        });
        const messageId = randomUUID();
        const timestamp = new Date().toISOString();
        const signature = sign(null, Buffer.from(`${messageId}.${timestamp}.${payload}`), privateKey).toString("base64");
        try {
          await fetch(webhookUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Kick-Event-Type": "chat.message.sent",
              "Kick-Event-Version": "1",
              "Kick-Event-Message-Id": messageId,
              "Kick-Event-Message-Timestamp": timestamp,
              "Kick-Event-Signature": signature
            },
            body: payload
          });
        } catch {
          // Aggregator not up yet; webhook delivery retries on the next tick.
        }
      }, 2400 + Math.random() * 600);
      kickSubscriptions.set(slug, timer);
      timers.push(timer);
    }
    response.status(201).json({ data: ids.map((id) => ({ broadcaster_user_id: id, event: "chat.message.sent", version: 1 })) });
  });

  // --- X filtered stream + users lookup ---
  app.get("/x/2/tweets/search/stream", (request, response) => {
    response.setHeader("Content-Type", "application/json");
    response.setHeader("Transfer-Encoding", "chunked");
    response.flushHeaders();
    let postIndex = 0;
    const timer = setInterval(() => {
      const channel = pick(channels);
      const fromCreator = postIndex++ % 4 === 3;
      const username = fromCreator ? xHandles[channel] : pick(chatters);
      const post = {
        data: {
          id: randomUUID(),
          text: fromCreator ? pick(xPosts[channel]) : `@${xHandles[channel]} ${pick(xReplies)}`,
          author_id: `u-${username.toLowerCase()}`
        },
        includes: { users: [{ id: `u-${username.toLowerCase()}`, username }] },
        matching_rules: [{ id: `rule-${channel}`, tag: xHandles[channel] }]
      };
      response.write(`${JSON.stringify(post)}\r\n`);
    }, 3800);
    const keepAlive = setInterval(() => response.write("\r\n"), 10_000);
    timers.push(timer, keepAlive);
    request.on("close", () => {
      clearInterval(timer);
      clearInterval(keepAlive);
    });
  });

  app.get("/x/2/users/by", (request, response) => {
    const usernames = String(request.query.usernames ?? "").split(",").filter(Boolean);
    const data = usernames.flatMap((username) => {
      const channel = channels.find((c) => xHandles[c].toLowerCase() === username.toLowerCase());
      if (!channel) return [];
      return [{
        id: `u-${channel}`,
        username: xHandles[channel],
        public_metrics: { followers_count: reach[channel], tweet_count: 1200 }
      }];
    });
    response.json({ data });
  });

  // --- Twitch IRC over WebSocket ---
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    if (request.url?.startsWith("/twitch/irc")) {
      wss.handleUpgrade(request, socket, head, (ws) => wss.emit("connection", ws, request));
    } else {
      socket.destroy();
    }
  });

  wss.on("connection", (socket) => {
    const joined = new Set<string>();
    socket.on("message", (data) => {
      for (const line of data.toString().split("\r\n")) {
        if (line.startsWith("NICK")) {
          socket.send(":tmi.twitch.tv 001 mock :Welcome, GLHF!\r\n");
        } else if (line.startsWith("JOIN")) {
          for (const raw of line.slice(5).split(",")) {
            const login = raw.replace("#", "").trim().toLowerCase();
            if (channelByTwitchLogin.has(login)) joined.add(login);
          }
        } else if (line.startsWith("PING")) {
          socket.send(`${line.replace("PING", "PONG")}\r\n`);
        }
      }
    });
    const timer = setInterval(() => {
      if (joined.size === 0) return;
      const login = pick([...joined]);
      const channel = channelByTwitchLogin.get(login)!;
      const fromCreator = Math.random() < 0.12;
      const author = fromCreator ? login : pick(chatters);
      const body = fromCreator ? pick(creatorLines[channel]) : pick(chatLines);
      socket.send(`:${author}!${author}@${author}.tmi.twitch.tv PRIVMSG #${login} :${body}\r\n`);
    }, 1600 + Math.random() * 500);
    timers.push(timer);
    socket.on("close", () => clearInterval(timer));
  });

  const port = options.port ?? Number(process.env.MOCK_PORT ?? 4200);
  return new Promise((resolve) => {
    server.listen(port, () => {
      const address = server.address();
      const boundPort = typeof address === "object" && address ? address.port : port;
      resolve({
        port: boundPort,
        close: () =>
          new Promise<void>((done) => {
            for (const timer of timers) clearInterval(timer);
            for (const client of wss.clients) client.terminate();
            server.close(() => done());
            server.closeAllConnections();
          })
      });
    });
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop() ?? "")) {
  const mock = await createMockPlatforms();
  console.log(`Mock platform APIs listening on http://localhost:${mock.port}`);
}
