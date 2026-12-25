import type { Page } from "@playwright/test";
import type browser from "webextension-polyfill";
import {
  changeSettings,
  expect,
  openWindow,
  sessionRows,
  test,
  windowUrls,
} from "./fixtures";

declare const chrome: typeof browser;

/** Every web tab, leaving out Tabitha's full view. Restore stubs stay in. */
function webTabs(page: Page) {
  return page.evaluate(async () => {
    const tabs = await chrome.tabs.query({});

    return tabs
      .filter((tab) => !tab.url!.includes("/src/popup/"))
      .map(({ url, active, pinned }) => ({ url: url!, active, pinned }));
  });
}

test("a current tab in another window is switched to, not reopened", async ({
  view,
  server,
  openView,
}) => {
  await openView();
  await openWindow(view, [server.url("Gamma"), server.url("Delta")]);
  await view.bringToFront();
  // Headless Chromium never moves the last focused window: record the request.
  await view.evaluate(() => {
    const update = chrome.windows.update.bind(chrome.windows);

    chrome.windows.update = (id, info) => {
      if (info.focused) document.body.dataset.focused = String(id);

      return update(id, info);
    };
  });
  await view.getByRole("link", { name: "Delta" }).click();

  await expect
    .poll(() =>
      view.evaluate(async () => {
        const { tabs } = await chrome.windows.getLastFocused({
          populate: true,
        });

        return tabs!.find((tab) => tab.active)!.url;
      }),
    )
    .toBe(server.url("Delta"));

  const delta = await view.evaluate(async (url) => {
    const tabs = await chrome.tabs.query({});

    return tabs.find((tab) => tab.url === url)!.windowId;
  }, server.url("Delta"));

  await expect(view.locator("body")).toHaveAttribute(
    "data-focused",
    String(delta),
  );
  expect((await webTabs(view)).map((tab) => tab.url)).toHaveLength(2);
});

for (const discarded of [true, false]) {
  test(`a saved tab opens when clicked, unloaded setting ${discarded ? "on" : "off"}`, async ({
    view,
    server,
    extensionUrl,
    openTabs,
    openView,
  }) => {
    const [alpha] = await openTabs("Alpha");
    await openView();
    await changeSettings(view, { discarded });
    await expect(view.getByRole("link")).toHaveText(["Alpha"]);
    await view.getByRole("button", { name: "Save", exact: true }).click();
    await expect(view.getByText(/^Saved /)).toBeVisible();
    await alpha!.close();
    await expect.poll(() => webTabs(view)).toEqual([]);

    await view.getByRole("link", { name: "Alpha" }).click();

    const stub = `${extensionUrl("src/discarded/index.html")}?url=`;

    await expect
      .poll(() => webTabs(view))
      .toEqual([
        {
          url: discarded ? expect.stringContaining(stub) : server.url("Alpha"),
          active: !discarded,
          pinned: false,
        },
      ]);
  });
}

test("a Ctrl+click on a saved tab keeps the browser's link behaviour", async ({
  view,
  server,
  openTabs,
  openView,
}) => {
  const [alpha] = await openTabs("Alpha");
  await openView();
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(view.getByText(/^Saved /)).toBeVisible();
  await alpha!.close();

  await view
    .getByRole("link", { name: "Alpha" })
    .click({ modifiers: ["Control"] });

  // "Restore tabs unloaded" is on: the extension would have opened a stub.
  await expect
    .poll(() => windowUrls(view))
    .toEqual([[expect.any(String), server.url("Alpha")]]);
});

test("restores a pinned tab as pinned with the unloaded setting on", async ({
  view,
  server,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta");
  await openView();
  await changeSettings(view, { excludePinned: false });
  await view.evaluate(async (url) => {
    const tabs = await chrome.tabs.query({});
    const alpha = tabs.find((tab) => tab.url === url)!;

    await chrome.tabs.update(alpha.id!, { pinned: true });
  }, server.url("Alpha"));
  await expect(view.getByRole("link")).toHaveText(["Alpha", "Beta"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();

  const rows = sessionRows(view);

  await expect(rows).toContainText("1 window · 2 tabs");
  await rows.hover();
  await rows.getByRole("button", { name: "Restore session" }).click();

  // The open Alpha plus the restored one.
  await expect
    .poll(async () => (await webTabs(view)).filter((tab) => tab.pinned))
    .toHaveLength(2);
});
