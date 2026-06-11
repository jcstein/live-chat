import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The client connects to window.location.origin when VITE_SERVER_URL is unset
// (same-origin in production), so proxy API + socket traffic to the local server.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/socket.io": { target: "http://localhost:4100", ws: true },
      "/health": "http://localhost:4100",
      "/webhooks": "http://localhost:4100"
    }
  }
});
