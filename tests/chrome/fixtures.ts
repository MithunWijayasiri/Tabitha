import { chromium, test as base, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import type browser from "webextension-polyfill";
import { startServer, type Server } from "../server";

/** The extension API of the pages and worker `evaluate` runs in. */
declare const chrome: typeof browser & {
  system: {
    display: {
      getInfo: () => Promise<{ bounds: { width: number; height: number } }[]>;
    };
  };
};

const dist = fileURLToPath(new URL("../../dist/chrome", import.meta.url));

export const FULL_VIEW = "src/popup/index.html?tab=true";
export const POPUP = "src/popup/index.html";
export const OPTIONS = "src/options/index.html";

interface Fixtures {
  extensionUrl: (path: string) => string;
  /** The context's first tab, which the tests load extension pages into. */
  view: Page;
  /** Opens one tab per name in the view's window, titled after the name. */
  openTabs: (...names: string[]) => Promise<Page[]>;
  /** Loads an extension page into `view` and brings it on screen. */
  openView: (path?: string) => Promise<void>;
}

export const test = base.extend<Fixtures, { server: Server }>({
  server: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const server = await startServer();

      await use(server);

      server.close();
    },
    { scope: "worker" },
  ],

  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const headless = !process.env.HEADED;
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless,
      // Keeps every window on the 1280x720 headless screen: Chrome refuses to
      // restore one that is more than half outside it.
      viewport: { width: 1000, height: 600 },
      args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
    });

    // Headless Chromium crashes in system.display.getInfo, which restoring a window calls.
    if (headless) {
      const worker =
        context.serviceWorkers()[0] ??
        (await context.waitForEvent("serviceworker"));

      await worker.evaluate(() => {
        chrome.system.display.getInfo = async () => [
          { bounds: { width: 1280, height: 720 } },
        ];
      });
    }

    await use(context);

    await context.close();
  },

  extensionUrl: async ({ context }, use) => {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));

    const { host } = new URL(worker.url());

    await use((path) => `chrome-extension://${host}/${path}`);
  },

  view: async ({ context }, use) => {
    await use(context.pages()[0]!);
  },

  openTabs: async ({ context, server }, use) => {
    await use(async (...names) => {
      const pages: Page[] = [];

      for (const name of names) {
        const page = await context.newPage();

        await page.goto(server.url(name));

        pages.push(page);
      }

      return pages;
    });
  },

  openView: async ({ view, extensionUrl }, use) => {
    await use(async (path = FULL_VIEW) => {
      await view.goto(extensionUrl(path));
      await view.bringToFront();
    });
  },
});

export { expect } from "@playwright/test";

/** Rows of the saved-session list: the only list items that carry a heading. */
export const sessionRows = (page: Page) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading") });

/** Writes settings from an extension page, then reloads it so it starts with them. */
export async function changeSettings(
  page: Page,
  settings: Record<string, unknown>,
) {
  await page.evaluate(
    (items) =>
      chrome.storage.local.set(
        Object.fromEntries(
          Object.entries(items).map(([key, value]) => [
            `tabitha.${key}`,
            value,
          ]),
        ),
      ),
    settings,
  );

  await page.reload();
}

/** Opens one more window holding a tab per URL. */
export function openWindow(page: Page, urls: string[]) {
  return page.evaluate(async (url) => {
    await chrome.windows.create({ url });
  }, urls);
}

/** Tab URLs of every open window. */
export function windowUrls(page: Page) {
  return page.evaluate(async () => {
    const windows = await chrome.windows.getAll({ populate: true });

    return windows.map((window) => window.tabs!.map((tab) => tab.url!));
  });
}
