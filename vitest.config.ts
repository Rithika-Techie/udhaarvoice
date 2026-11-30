// ABOUTME: Configures Vitest for unit testing with TypeScript path aliases.
// ABOUTME: Maps @/* imports to src/* for clean module resolution in tests.
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
