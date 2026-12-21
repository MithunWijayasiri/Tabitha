import { defineConfig } from "vite";
import { dir, isDEV } from "./tools/constants.ts";
import { sharedConfig } from "./vite.config.ts";
import { resolve } from "path";

// https://vitejs.dev/config/
export default defineConfig({
  ...sharedConfig,

  build: {
    outDir: dir,
    emptyOutDir: false,

    // see vite.config.ts — oxc minifier breaks svelte runtime code
    minify: "terser",

    ...(isDEV && {
      watch: {},
      sourcemap: "inline",
    }),

    rollupOptions: {
      input: {
        background: resolve("src/background/background.ts"),
      },
      output: {
        format: "iife",
        entryFileNames: "src/background/background.js",
      },
    },
  },
});
