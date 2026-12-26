import { fileURLToPath } from "node:url";
import { expect, test as base } from "@playwright/test";
import { Builder, By, Key, until, type Locator } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";
import { startServer, type Server } from "../server";

const EXTENSION_DIR = fileURLToPath(
  new URL("../../dist/firefox", import.meta.url),
);
const EXTENSION_ID = "tabitha@mithunwijayasiri.dev";
// Pinned through a pref: Firefox otherwise picks a random one per profile.
const UUID = "7ab17a00-0000-4000-8000-000000000001";
const WIDGET_ID = "tabitha_mithunwijayasiri_dev-browser-action";

export const FULL_VIEW = "popup/index.html?tab=true";
export const OPTIONS = "options/index.html";

export interface TabState {
  url: string;
  active: boolean;
  discarded: boolean;
}

export interface WindowState {
  id: number;
  tabs: TabState[];
}

async function launch(downloadDir: string) {
  const options = new firefox.Options();
  if (!process.env.HEADED) options.addArguments("-headless");
  options.setPreference(
    "extensions.webextensions.uuids",
    JSON.stringify({ [EXTENSION_ID]: UUID }),
  );
  options.setPreference("browser.download.folderList", 2);
  options.setPreference("browser.download.dir", downloadDir);
  options.setPreference("browser.download.useDownloadDir", true);
  // Needed for the chrome context: extension pages and the toolbar popup are out of reach without it.
  const service = new firefox.ServiceBuilder().addArguments(
    "--allow-system-access",
  );
  const driver = (await new Builder()
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    .setFirefoxService(service)
    .build()) as firefox.Driver;

  // The caller never sees a driver whose setup failed, so it cannot quit it.
  try {
    await driver.manage().window().setRect({ width: 1280, height: 800 });
    await driver.installAddon(EXTENSION_DIR, true);
  } catch (error) {
    await driver.quit();

    throw error;
  }

  return driver;
}

export class App {
  constructor(
    readonly driver: firefox.Driver,
    readonly server: Server,
    readonly downloadDir: string,
  ) {}

  /** Runs in the current page; on an extension page `browser.*` is in scope. */
  run<T>(script: string, ...args: unknown[]) {
    return this.driver.executeScript<T>(script, ...args);
  }

  async inBrowserUi<T>(script: string, ...args: unknown[]) {
    await this.driver.setContext(firefox.Context.CHROME);
    try {
      return await this.driver.executeScript<T>(script, ...args);
    } finally {
      await this.driver.setContext(firefox.Context.CONTENT);
    }
  }

  /** Loads local pages: the first in the current tab, the rest in new tabs beside it. */
  async openPages(...names: string[]) {
    for (const [index, name] of names.entries()) {
      if (index) await this.driver.switchTo().newWindow("tab");

      await this.driver.get(this.server.url(name));
    }
  }

  /** Opens a local page in a new tab beside `page`, then returns to the current tab. */
  async addTab(page: string, name: string) {
    const current = await this.driver.getWindowHandle();

    await this.driver.switchTo().window(page);
    await this.driver.switchTo().newWindow("tab");
    await this.openPages(name);
    await this.driver.switchTo().window(current);
  }

  /** Opens an extension page in a new tab: WebDriver may not navigate to moz-extension: itself. */
  async openExtension(page: string) {
    const before = await this.driver.getAllWindowHandles();

    await this.inBrowserUi(
      "gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);",
      `moz-extension://${UUID}/src/${page}`,
    );

    let opened: string | undefined;

    await expect
      .poll(async () => {
        const handles = await this.driver.getAllWindowHandles();

        opened = handles.find((handle) => !before.includes(handle));

        return opened;
      })
      .toBeDefined();
    await this.driver.switchTo().window(opened!);
    // The new tab starts on about:blank.
    await expect
      .poll(() =>
        this.run(
          `return location.href !== "about:blank" && document.readyState === "complete"`,
        ),
      )
      .toBe(true);

    return opened!;
  }

  async find(locator: Locator) {
    const element = await this.driver.wait(
      until.elementLocated(locator),
      10_000,
    );

    await this.driver.wait(until.elementIsVisible(element), 10_000);

    return element;
  }

  async click(locator: Locator) {
    const element = await this.find(locator);

    await element.click();
  }

  async hover(locator: Locator) {
    const origin = await this.find(locator);

    await this.driver.actions().move({ origin }).perform();
  }

  async press(key: string) {
    await this.driver.actions().sendKeys(key).perform();
  }

  async openPalette() {
    await this.driver
      .actions()
      .keyDown(Key.CONTROL)
      .sendKeys("k")
      .keyUp(Key.CONTROL)
      .perform();

    return this.find(paletteInput);
  }

  /** Whitespace-collapsed text of every match, unaffected by CSS casing. */
  texts(css: string) {
    return this.run<string[]>(
      `return [...document.querySelectorAll(arguments[0])]
         .map((el) => el.textContent.replace(/\\s+/g, " ").trim())`,
      css,
    );
  }

  /** Titles of the saved sessions, in list order. */
  sessionTitles() {
    return this.texts("li h2");
  }

  /** Keys pressed before the first tab read reach a view with nothing to act on. */
  async waitForCurrentSession(tabs: number) {
    const card = await this.find(currentSessionCard);

    await expect
      .poll(() => card.getText())
      .toMatch(new RegExp(`\\b${tabs} tabs?\\b`, "i"));
  }

  getSetting(key: string) {
    return this.run(
      `const key = "tabitha." + arguments[0];
       return browser.storage.local.get(key).then((items) => items[key] ?? null)`,
      key,
    );
  }

  /** `null` without an autosave alarm, `"once"` for one that does not repeat. */
  alarmPeriod() {
    return this.run(
      `return browser.alarms.get("tabitha-autosave")
         .then((alarm) => (alarm ? (alarm.periodInMinutes ?? "once") : null))`,
    );
  }

  /** Turns autosave on; call from the Saving options page. */
  async enableAutosave() {
    await this.click(switchLabel("Autosave"));
    // The background replaces the alarm when it schedules: a one-shot fired before that is lost.
    await expect.poll(() => this.alarmPeriod()).toBe(15);
  }

  /** Waits until the background is done with the alarms fired so far; `period` is what it schedules. */
  async settleAutosave(period: number | null) {
    // It handles alarms and reschedules in order, so it replaces or clears this one after them.
    await this.run(
      `browser.alarms.create("tabitha-autosave", { delayInMinutes: 60 });
       return browser.runtime.sendMessage({ message: "scheduleAutoSave" })`,
    );
    await expect.poll(() => this.alarmPeriod()).toBe(period);
  }

  /** Fires the autosave alarm now; call from an extension page. */
  fireAutosave() {
    return this.run(
      `return new Promise((resolve) => {
         browser.alarms.onAlarm.addListener(function fired() {
           browser.alarms.onAlarm.removeListener(fired);
           resolve();
         });
         browser.alarms.create("tabitha-autosave", { when: Date.now() });
       })`,
    );
  }

  async setSettings(settings: Record<string, unknown>) {
    await this.run(
      "return browser.storage.local.set(JSON.parse(arguments[0]))",
      JSON.stringify(
        Object.fromEntries(
          Object.entries(settings).map(([key, value]) => [
            `tabitha.${key}`,
            value,
          ]),
        ),
      ),
    );
  }

  /** Fills the title dialog and confirms it. */
  async submitTitle(title: string) {
    const input = await this.find(dialogInput);

    await input.sendKeys(title);
    // Separate call: one batch of keys lands before the dialog has enabled submit.
    await input.sendKeys(Key.ENTER);
  }

  /** Saves the current session from the full view under `title`. */
  async saveSession(title: string) {
    await this.setSettings({ doNotAskForTitle: false });

    // Save does nothing until the first tab read: the card shows no tabs until then.
    const card = await this.find(currentSessionCard);

    await expect.poll(() => card.getText()).not.toMatch(/\b0 tabs\b/i);
    await this.click(saveButton);
    await this.submitTitle(title);
    await this.waitForSelected(title);
  }

  /** A new session is listed before it becomes the selection, which the detail pane shows. */
  async waitForSelected(title: string) {
    await expect.poll(() => this.sessionTitles()).toContain(title);
    // The pane heading is the only h2 followed by a paragraph.
    await expect.poll(() => this.texts("h2:has(+ p)")).toEqual([title]);
  }

  /** Row actions exist only while the row is hovered. */
  async rowAction(title: string, action: string) {
    await this.hover(sessionRow(title));
    await this.click(
      By.xpath(`${sessionRowPath(title)}//button[@aria-label="${action}"]`),
    );
  }

  /** Every window's tabs, without Tabitha's own pages. */
  windows() {
    return this.run<WindowState[]>(
      `return browser.windows.getAll({ populate: true }).then((windows) =>
         windows.map(({ id, tabs }) => ({
           id,
           tabs: tabs
             .filter((tab) => !tab.url.startsWith(browser.runtime.getURL("")))
             .map(({ url, active, discarded }) => ({ url, active, discarded })),
         })))`,
    );
  }

  /** Clicks the toolbar button and returns a reader for the popup's document. */
  async openToolbarPopup() {
    await this.inBrowserUi(
      `CustomizableUI.addWidgetToArea(arguments[0], "nav-bar");
       document.getElementById(arguments[0])
         .querySelector(".unified-extensions-item-action-button").click();`,
      WIDGET_ID,
    );

    const popup = `document.querySelector("browser.webextension-popup-browser")`;

    await expect
      .poll(() =>
        this.inBrowserUi<number>(
          `return ${popup}?.getBoundingClientRect().height ?? 0`,
        ),
      )
      .toBeGreaterThan(200);

    // The popup is no WebDriver window: a frame script reads its document.
    return async <T>(expression: string) => {
      await this.driver.setContext(firefox.Context.CHROME);
      try {
        return await this.driver.executeAsyncScript<T>(
          `const [expression, done] = arguments;
           const { messageManager } = ${popup};
           const channel = "tabitha-popup-" + Math.random();
           const listener = ({ data }) => {
             messageManager.removeMessageListener(channel, listener);
             done(data);
           };
           messageManager.addMessageListener(channel, listener);
           messageManager.loadFrameScript(
             "data:," + encodeURIComponent(
               "sendAsyncMessage(" + JSON.stringify(channel) + ", (" + expression + "));",
             ),
             false,
           );`,
          expression,
        );
      } finally {
        await this.driver.setContext(firefox.Context.CONTENT);
      }
    };
  }
}

/** The checkbox is visually hidden: the label is what a user clicks. */
export const switchLabel = (name: string) =>
  By.xpath(`//label[.//input[@aria-label="${name}"]]`);

// XPath has no quote escaping: titles with a `"` are not supported.
const sessionRowPath = (title: string) => `//li[.//h2[.="${title}"]]`;

export const sessionRow = (title: string) => By.xpath(sessionRowPath(title));

export const currentSessionCard = By.xpath(
  '//button[h2[normalize-space()="Current session"]]',
);
export const saveButton = By.xpath(
  '//button[h2[normalize-space()="Current session"]]/following-sibling::button',
);
export const exportButton = By.xpath(
  '//button[normalize-space()="Export sessions"]',
);
export const fileInput = By.css('input[type="file"]');
export const searchInput = By.css(
  'input[aria-label="Search sessions and tabs"]',
);
export const paletteInput = By.css('input[aria-label="Command"]');
export const dialogInput = By.css('dialog[open] input[type="text"]');
export const dialogButton = (name: string) =>
  By.xpath(`//dialog[@open]//button[normalize-space()="${name}"]`);

export const test = base.extend<{ app: App }>({
  // Playwright reads the fixtures from the pattern, so it has to stay even when empty.
  // eslint-disable-next-line no-empty-pattern
  app: async ({}, use, testInfo) => {
    const downloadDir = testInfo.outputPath("downloads");
    const server = await startServer();
    let driver: firefox.Driver | undefined;

    try {
      driver = await launch(downloadDir);
      await use(new App(driver, server, downloadDir));
    } finally {
      // First: it cannot fail, quit() can.
      server.close();
      await driver?.quit();
    }
  },
});

export { expect };
