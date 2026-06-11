# Market Bubble Live Tape

Unified Twitch, Kick, and X chat aggregator for the Market Bubble vibe-code challenge.

## Quick Start

```bash
npm install
npm run dev
```

Local URLs:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:4100`
- Mock platform APIs: `http://localhost:4200`

## Data Modes

The connectors speak the real platform protocols (Twitch IRC + Helix, Kick public API + signed webhooks, X filtered stream); the mode only changes which endpoints they point at.

| Command | Mode | What it does |
| --- | --- | --- |
| `npm run dev` | `mock` | Starts a local mock of the Twitch/Kick/X APIs and runs the real connectors against it. |
| `npm run dev:live` | `live` | Connectors target the real APIs. Live setup is not production-ready yet; see [`docs/LIVE_API_SETUP.md`](docs/LIVE_API_SETUP.md). |
| `npm run dev:replay` | `replay` | Scripted demo feed, zero network dependencies. |

Set `TWITCH_MODE` / `KICK_MODE` / `X_MODE` to mix modes per platform (e.g. Twitch live, X mocked). Do not switch all platforms to live until the implementation gaps in [`docs/LIVE_API_SETUP.md`](docs/LIVE_API_SETUP.md) are resolved.

## Stream Overlay

Open `http://localhost:5173/?overlay=1` for an OBS/browser-source overlay (dark, broadcast-editorial styling to match the show). Type is tuned for a **420x900 browser source at 1080p** — add it at that size and place it over open space in the layout. Use `theme=light` for light segments, `scale=1.2` (0.6-2) to grow/shrink all overlay type, `controls=1` to pin the theme switcher while tuning, and `limit=N` to fix the message count.

Messages authored by the creators themselves (Banks, Ansem, Market Bubble) render their handle as an inverted serif banner; regular chatters show as `@user in <channel>`.

## Deploy to Render

The repository includes a `render.yaml` Blueprint that deploys the built client,
aggregator server, and mock platform APIs as one Render Web Service.

1. Push this repository to GitHub.
2. In Render, choose **New > Blueprint** and select the repository.
3. Apply the Blueprint and wait for `/health` to report healthy.

The default Blueprint uses mock mode and Render's free plan. Free services sleep
after 15 minutes without inbound traffic and are not suitable for a live
broadcast. Change `plan: free` to `plan: starter` before an event that needs an
always-on feed.

For real platform traffic, follow [`docs/LIVE_API_SETUP.md`](docs/LIVE_API_SETUP.md).
The deployed mock demo is complete, but the current live connectors still need
authentication and protocol corrections before credentials should be added.
