// @ts-check
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://mithunwijayasiri.github.io",
  base: "/Tabitha",
  // The default drops line breaks between words and inline tags.
  compressHTML: true,
  vite: { plugins: [tailwindcss()] },
});
