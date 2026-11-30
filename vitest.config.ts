import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(process.cwd(), "src"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Each file gets a fresh process so the SQLite singleton and the native
    // driver are never shared between suites.
    pool: "forks",
    clearMocks: true,
  },
});
