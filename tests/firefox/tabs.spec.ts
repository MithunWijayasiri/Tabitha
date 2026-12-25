import { By, Key } from "selenium-webdriver";
import { expect, FULL_VIEW, test, type App } from "./fixtures";

const tabLink = (title: string) =>
  By.xpath(`//li/a[normalize-space()="${title}"]`);

/** Every web tab, without Tabitha's own pages. */
const webTabs = async (app: App) =>
  (await app.windows()).flatMap((window) => window.tabs);

/** Saves Alpha, then closes it. Leaves the full view on the saved session. */
async function saveAlphaAndClose(app: App, discarded: boolean) {
  await app.openPages("Alpha");
  const page = await app.driver.getWindowHandle();
  const view = await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");
  await app.setSettings({ discarded });
  await app.driver.switchTo().window(page);
  await app.driver.close();
  await app.driver.switchTo().window(view);
}

test("a current tab in another window is switched to, not reopened", async ({
  app,
}) => {
  const { url } = app.server;

  await app.openExtension(FULL_VIEW);
  await app.run(
    `return browser.windows.create({ url: JSON.parse(arguments[0]) })
       .then(() => true)`,
    JSON.stringify([url("Gamma"), url("Delta")]),
  );
  // The new window took focus: hand it back, so only the click can move it.
  await app.run(
    `return browser.windows.getCurrent()
       .then(({ id }) => browser.windows.update(id, { focused: true }))
       .then(() => true)`,
  );
  await app.click(tabLink("Delta"));

  await expect
    .poll(() =>
      app.run(
        `return browser.windows.getLastFocused({ populate: true })
           .then(({ tabs }) => tabs.find((tab) => tab.active).url)`,
      ),
    )
    .toBe(url("Delta"));
  expect(
    (await webTabs(app)).filter((tab) => tab.url === url("Delta")),
  ).toHaveLength(1);
});

for (const discarded of [true, false]) {
  test(`a saved tab opens when clicked, unloaded setting ${discarded ? "on" : "off"}`, async ({
    app,
  }) => {
    await saveAlphaAndClose(app, discarded);
    // Reading the view's handle would re-activate it, so activations are recorded.
    await app.run(
      `window.__activated = [];
       browser.tabs.onActivated.addListener(({ tabId }) =>
         window.__activated.push(tabId));`,
    );

    await app.click(tabLink("Alpha"));

    await expect
      .poll(async () =>
        (await webTabs(app)).map((tab) => [tab.url, tab.discarded]),
      )
      .toEqual([[app.server.url("Alpha"), discarded]]);
    await expect
      .poll(() => app.run<number>("return window.__activated.length"))
      .toBe(discarded ? 0 : 1);
  });
}

test("a Ctrl+click on a saved tab keeps the browser's link behaviour", async ({
  app,
}) => {
  await saveAlphaAndClose(app, true);

  const link = await app.find(tabLink("Alpha"));

  await app.driver
    .actions()
    .keyDown(Key.CONTROL)
    .click(link)
    .keyUp(Key.CONTROL)
    .perform();

  // "Restore tabs unloaded" is on: the extension would have opened it unloaded.
  await expect
    .poll(async () =>
      (await webTabs(app)).map((tab) => [tab.url, tab.discarded]),
    )
    .toEqual([[app.server.url("Alpha"), false]]);
});

test("restores a pinned tab as pinned with the unloaded setting on", async ({
  app,
}) => {
  await app.openPages("Alpha", "Beta");
  await app.openExtension(FULL_VIEW);
  await app.setSettings({ excludePinned: false });
  await app.run(
    `return browser.tabs.query({ title: "Alpha" })
       .then(([tab]) => browser.tabs.update(tab.id, { pinned: true }))
       .then(() => true)`,
  );
  await app.saveSession("Work");
  await app.rowAction("Work", "Restore session");

  // The open Alpha plus the restored one.
  await expect
    .poll(() =>
      app.run(
        `return browser.tabs.query({ pinned: true })
           .then((tabs) => tabs.map((tab) => tab.url))`,
      ),
    )
    .toEqual([app.server.url("Alpha"), app.server.url("Alpha")]);
});
