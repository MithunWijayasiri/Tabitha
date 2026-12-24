import { defineConfig } from "vitest/config";
import { sharedConfig } from "./vite.config.ts";

export default defineConfig({
  ...sharedConfig,
  test: {
    environment: "node",
    coverage: {
      // .svelte files are left out: no svelte plugin here, so they don't compile
      include: ["src/**/*.ts"],
      exclude: ["**/*.test.ts", "**/*.d.ts"],
      reporter: ["text", "lcovonly"],
    },
  },
});
