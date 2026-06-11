# Market Bubble Live Tape

Unified Twitch, Kick, and X chat aggregator for the Market Bubble vibe-code challenge.

## Quick Start

```bash
npm install
npm run dev
```

The intended local URLs are:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:4100`

## Stream Overlay

Open `http://localhost:5173/?overlay=1&theme=clear` for an OBS/browser-source overlay. Use `theme=dark` or `theme=light` when the stream background needs contrast. Add `controls=1` to pin the overlay theme switcher while tuning.

## Demo Data

The app ships with replay-mode sources for Banks, Ansem, and Market Bubble on Twitch, Kick, and X. Twitch/Kick contribute live viewer-style totals; X uses reach because X does not expose a Twitch-style live viewer count for ordinary posts.
