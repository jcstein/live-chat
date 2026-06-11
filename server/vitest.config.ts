import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Only run source tests; dist/ holds stale compiled copies after builds.
    include: ["src/**/*.test.ts"]
  }
});
