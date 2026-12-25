import { By } from "selenium-webdriver";
import { expect, FULL_VIEW, test } from "./fixtures";

test("Restore session opens new windows with inactive tabs discarded", async ({
  app,
}) => {
  const { url } = app.server;

  await app.openPages("Alpha", "Beta");
  await app.driver.switchTo().newWindow("window");
  await app.openPages("Gamma", "Delta");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");

  const before = (await app.windows()).map((window) => window.id);
  const restored = async () =>
    (await app.windows()).filter((window) => !before.includes(window.id));

  await app.rowAction("Work", "Restore session");

  await expect
    .poll(async () =>
      (await restored())
        .map((window) => window.tabs.map((tab) => tab.url))
        .sort(),
    )
    .toEqual([
      [url("Alpha"), url("Beta")],
      [url("Gamma"), url("Delta")],
    ]);
  // Each window loads only the tab it ends up showing.
  await expect
    .poll(async () =>
      (await restored()).map((window) =>
        window.tabs.map((tab) => tab.discarded !== tab.active),
      ),
    )
    .toEqual([
      [true, true],
      [true, true],
    ]);
});

for (const discarded of [true, false]) {
  test(`Open in this window appends the tabs, unloaded setting ${discarded ? "on" : "off"}`, async ({
    app,
  }) => {
    const { url } = app.server;

    await app.openPages("Alpha", "Beta");
    const pages = await app.driver.getAllWindowHandles();
    const view = await app.openExtension(FULL_VIEW);
    await app.saveSession("Work");
    await app.setSettings({ discarded });

    // Closed, so every web tab afterwards is a restored one.
    for (const page of pages) {
      await app.driver.switchTo().window(page);
      await app.driver.close();
    }

    await app.driver.switchTo().window(view);
    await app.rowAction("Work", "Open in this window");

    await expect
      .poll(async () => (await app.texts("footer")).join())
      .toContain("Opened 2 tabs in this window");
    await expect
      .poll(async () => (await app.windows()).map((window) => window.tabs))
      .toEqual([
        [
          { url: url("Alpha"), active: false, discarded },
          { url: url("Beta"), active: false, discarded },
        ],
      ]);
  });
}

test("a window name in a saved session opens just that window", async ({
  app,
}) => {
  await app.openPages("Alpha");
  await app.driver.switchTo().newWindow("window");
  await app.openPages("Beta");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");

  const before = (await app.windows()).map((window) => window.id);

  await app.click(By.xpath('//button[normalize-space()="Window 2"]'));

  await expect
    .poll(async () =>
      (await app.windows())
        .filter((window) => !before.includes(window.id))
        .map((window) => window.tabs.map((tab) => tab.url)),
    )
    .toEqual([[app.server.url("Beta")]]);
});
