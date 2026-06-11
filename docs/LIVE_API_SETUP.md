# Live API Setup and Handoff

This document is the source of truth for an agent or developer preparing the
app for real Twitch, Kick, and X traffic.

## Current Status

| Platform | Mock mode | Live mode | Main blocker |
| --- | --- | --- | --- |
| Twitch | Working and tested | Not ready | IRC authentication is not implemented. |
| Kick | Working and tested | Not ready | Subscription payload, broadcaster IDs, and signature algorithm differ from the real API. |
| X | Working and tested | Incomplete | A bearer token is accepted, but filtered-stream rules are not created by the app. |

Do not tell an operator that setting the variables in `.env.example` is enough.
Use per-platform mode overrides while implementing and verifying one connector
at a time.

```env
DATA_MODE=mock
TWITCH_MODE=live
KICK_MODE=mock
X_MODE=mock
```

## Source Configuration

The monitored accounts are currently hard-coded in
`server/src/data/sources.ts`:

- Twitch channel login: `channelId` or `handle`
- Kick: currently stores a handle-like string, but the real subscription API
  requires a numeric broadcaster user ID when using an app access token
- X username: `handle`

Confirm every handle and numeric ID before enabling a platform. A future
implementation should move these values to configuration or persistent storage.

## Twitch

### Operator setup

1. Sign in to the [Twitch Developer Console](https://dev.twitch.tv/console),
   enable 2FA, and register an application.
2. Store its client ID and secret in Render:

   ```env
   TWITCH_CLIENT_ID=...
   TWITCH_CLIENT_SECRET=...
   ```

3. Create or select a Twitch bot account.
4. Obtain a **user access token** for that account with `chat:read`. Twitch's
   official IRC flow requires `PASS oauth:<token>` followed by the lowercase bot
   account name in `NICK`.

The client ID and secret only let this app obtain an app access token for Helix
viewer counts. They do not authenticate Twitch IRC chat.

### Required code work

- Add `TWITCH_BOT_USERNAME` and `TWITCH_USER_ACCESS_TOKEN` configuration.
- Send `PASS oauth:<token>` before `NICK <username>`.
- Handle authentication failure notices and token refresh/validation.
- Consider migrating chat ingestion to EventSub, which Twitch recommends over
  IRC for new integrations.

Official references:

- [Register a Twitch app](https://dev.twitch.tv/docs/authentication/register-app/)
- [Twitch OAuth flows](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/)
- [Twitch IRC authentication](https://dev.twitch.tv/docs/chat/irc/)

## Kick

### Operator setup

1. Enable 2FA on the Kick account.
2. Open Kick account settings, select the Developer tab, and create an app.
3. Obtain an OAuth token. Event subscriptions require the `events:subscribe`
   scope. Kick supports app and user access tokens.
4. Determine the real numeric broadcaster user ID for every monitored channel.
5. Set the public deployed base URL:

   ```env
   AGGREGATOR_PUBLIC_URL=https://market-bubble-live-tape.onrender.com
   KICK_ACCESS_TOKEN=...
   ```

6. Confirm the Kick app's webhook destination points to:

   ```text
   https://market-bubble-live-tape.onrender.com/webhooks/kick
   ```

### Required code work

The current Kick connector intentionally matches the local mock, not the final
production API. Before live mode:

- Replace handle strings with numeric `broadcaster_user_id` values.
- Subscribe once per broadcaster using the official body shape:

  ```json
  {
    "broadcaster_user_id": 123,
    "events": [{ "name": "chat.message.sent", "version": 1 }],
    "method": "webhook"
  }
  ```

- Remove the mock-only `broadcaster_user_ids` array and `webhook_url` body fields.
- Replace Ed25519 verification with Kick's documented RSA/SHA-256 signature
  verification using the public key from `/public/v1/public-key`.
- Refresh or regenerate OAuth tokens and avoid creating duplicate subscriptions
  on every restart.
- Add webhook idempotency using `Kick-Event-Message-Id`.

Official references:

- [Create a Kick app](https://docs.kick.com/getting-started/kick-apps-setup)
- [Kick OAuth 2.1](https://docs.kick.com/getting-started/generating-tokens-oauth2-flow)
- [Kick scopes](https://docs.kick.com/getting-started/scopes)
- [Subscribe to events](https://docs.kick.com/events/subscribe-to-events)
- [Webhook security](https://docs.kick.com/events/webhook-security)

## X

### Operator setup

1. Create an approved X developer account, Project, and App.
2. Confirm the Project has pay-per-use or Enterprise access to Filtered Stream.
3. Store the App bearer token in Render:

   ```env
   X_BEARER_TOKEN=...
   ```

4. Create a filtered-stream rule before connecting. For the current accounts, a
   starting rule is:

   ```text
   (from:Banks OR from:ansem OR from:MarketBubble) -is:retweet
   ```

5. Verify existing rules with `GET /2/tweets/search/stream/rules`, then add the
   rule with `POST /2/tweets/search/stream/rules`.

### Required code work

- Add startup rule reconciliation, or document a repeatable external command
  that creates the exact rule.
- Report a clear setup error when no rules exist.
- Confirm that the account tier permits both Filtered Stream and user metrics.
- Add rate-limit handling and reconnect backoff based on X guidance.

Official reference:

- [X Filtered Stream](https://docs.x.com/x-api/posts/filtered-stream/introduction)

## Render Rollout

Keep `DATA_MODE=mock` and enable one live connector at a time. In the Render
service's Environment page, add the required secret values and set a per-platform
override. Deploy, then inspect both the app's Connector Health panel and `/health`.

Success criteria for each live source:

- `mode` is `live`
- `status` becomes `live`, not `setup` or `degraded`
- `lastEventAt` changes after a real message arrives
- viewer or reach polling succeeds where supported
- no secrets appear in logs or browser assets

Only set `DATA_MODE=live` after all three connectors meet those checks.
