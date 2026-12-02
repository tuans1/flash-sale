import { defineConfig } from "vitest/config";

// Separate from vite.config.ts because the React Router plugin is not meant to run under Vitest.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "jsdom",
    include: ["app/**/*.test.{ts,tsx}"],
    setupFiles: ["./vitest.setup.ts"],
    // Fixed value so tests never depend on a developer's local .env.
    env: {
      VITE_API_URL: "http://api.test",
      SESSION_SECRET: "storefront-tests-only-not-a-real-secret",
    },
  },
});
