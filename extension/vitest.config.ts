import { defineConfig } from "vitest/config";
import { sharedConfig } from "./vite.config.ts";

export default defineConfig({
  ...sharedConfig,
  test: {
    environment: "node",
    // tests/ holds Playwright specs
    include: ["src/**/*.test.ts", "tools/**/*.test.ts"],
    coverage: {
      // .svelte files are left out: no svelte plugin here, so they don't compile
      include: ["src/**/*.ts"],
      exclude: ["**/*.test.ts", "**/*.d.ts"],
      // Codecov matches paths from the repo root.
      reporter: ["text", ["lcovonly", { projectRoot: ".." }]],
    },
  },
});
