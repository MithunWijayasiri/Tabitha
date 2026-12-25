import { defineConfig } from "@playwright/test";

// Both suites run against the production builds in dist/.
export default defineConfig({
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "chromium", testDir: "./tests/chrome" },
    // Playwright cannot load extensions in Firefox: these specs drive it with Selenium.
    { name: "firefox", testDir: "./tests/firefox" },
  ],
});
