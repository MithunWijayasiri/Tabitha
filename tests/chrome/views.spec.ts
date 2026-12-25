import type browser from "webextension-polyfill";
import {
  changeSettings,
  expect,
  FULL_VIEW,
  OPTIONS,
  POPUP,
  sessionRows,
  test,
} from "./fixtures";

declare const chrome: typeof browser;

test("popup offers the full view, the full view does not", async ({
  context,
  view,
  extensionUrl,
  openView,
}) => {
  const openFullView = view.getByRole("button", { name: "Open full view" });
  const settings = view.getByRole("button", { name: "Settings" });

  await openView(FULL_VIEW);

  await expect(settings).toBeVisible();
  await expect(openFullView).toHaveCount(0);

  await openView(POPUP);

  const opened = context.waitForEvent("page");
  const closed = view.waitForEvent("close");

  await openFullView.click();

  await expect(await opened).toHaveURL(extensionUrl(FULL_VIEW));
  await closed;
});

test("with the panel turned off, the popup opens the full view", async ({
  context,
  view,
  extensionUrl,
  openView,
}) => {
  await openView(OPTIONS);
  await changeSettings(view, { popupView: false });

  const popup = await context.newPage();
  const opened = context.waitForEvent("page");
  const closed = popup.waitForEvent("close");

  // "commit": the popup closes itself, possibly before it finishes loading.
  await popup.goto(extensionUrl(POPUP), { waitUntil: "commit" });

  await expect(await opened).toHaveURL(extensionUrl(FULL_VIEW));
  await closed;
});

test("options pages are routed by the hash", async ({
  view,
  extensionUrl,
  openView,
}) => {
  await openView(OPTIONS);

  const heading = view.getByRole("heading", { level: 2 }).first();
  const link = (name: string) => view.getByRole("link", { name, exact: true });

  await expect(heading).toHaveText("Interface");
  await expect(link("General")).toHaveAttribute("aria-current", "page");

  for (const [name, hash, title] of [
    ["Appearance", "appearance", "Appearance"],
    ["Backup", "backup", "Backup"],
    ["Shortcuts", "keyboard-shortcuts", "Keyboard shortcuts"],
    ["About", "about", "About"],
    ["General", "general", "Interface"],
  ] as const) {
    await link(name).click();

    await expect(view).toHaveURL(extensionUrl(`${OPTIONS}#${hash}`));
    await expect(heading).toHaveText(title);
    await expect(link(name)).toHaveAttribute("aria-current", "page");
  }

  await openView(`${OPTIONS}#backup`);
  await view.reload();

  await expect(heading).toHaveText("Backup");

  // The retired tags route lands on the page that took them over.
  await openView(OPTIONS);
  await openView(`${OPTIONS}#tags`);
  await view.reload();

  await expect(view).toHaveURL(extensionUrl(`${OPTIONS}#appearance`));
  await expect(heading).toHaveText("Appearance");
});

test("settings persist across a reload", async ({ view, openView }) => {
  await openView(OPTIONS);

  const skipPrompt = view.getByRole("switch", {
    name: "Skip the name prompt when saving",
  });

  await expect(skipPrompt).toBeChecked();

  // The checkbox itself is visually hidden: its label is what gets clicked.
  await view.getByText("Skip the name prompt when saving").click();
  await expect(skipPrompt).not.toBeChecked();

  await view.reload();

  await expect(view.getByRole("switch", { name: "Autosave" })).toBeVisible();
  await expect(skipPrompt).not.toBeChecked();

  await view.getByRole("link", { name: "Appearance" }).click();

  const dark = view.getByRole("button", { name: "Dark", exact: true });

  await dark.click();
  await expect(dark).toHaveAttribute("aria-pressed", "true");

  await view.reload();

  await expect(dark).toHaveAttribute("aria-pressed", "true");
  await expect(view.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("an unknown options route shows the general page", async ({
  view,
  openView,
}) => {
  await openView(`${OPTIONS}#nonsense`);

  await expect(view.getByRole("heading", { level: 2 }).first()).toHaveText(
    "Interface",
  );
});

test("back returns to the general page after opening a tab", async ({
  view,
  extensionUrl,
  openView,
}) => {
  await openView(OPTIONS);

  const heading = view.getByRole("heading", { level: 2 }).first();

  await view.getByRole("link", { name: "Appearance" }).click();
  await expect(heading).toHaveText("Appearance");

  await view.goBack();
  await expect(view).toHaveURL(extensionUrl(OPTIONS));

  // Product bug: going back to the address without a hash leaves the old page up.
  test.fail();
  await expect(heading).toHaveText("Interface");
});

test("URL filter input that matches no pattern is not stored", async ({
  view,
  openView,
}) => {
  await openView(OPTIONS);

  const filter = view.getByRole("textbox", {
    name: /Only save matching addresses/,
  });
  const enter = async (value: string) => {
    await filter.fill(value);
    await filter.blur();
  };
  const stored = () =>
    view.evaluate(
      async () =>
        (await chrome.storage.local.get("tabitha.urlFilterList"))[
          "tabitha.urlFilterList"
        ] ?? null,
    );

  await enter("not a pattern");
  await expect(filter).toHaveValue("");
  expect(await stored()).toBeNull();

  // Only the line that is a pattern is kept.
  await enter("https://example.com/*\nnot a pattern");
  await expect(filter).toHaveValue("https://example.com/*");
  await expect.poll(stored).toEqual(["https://example.com/*"]);

  await enter("still not a pattern");
  await expect(filter).toHaveValue("https://example.com/*");
  expect(await stored()).toEqual(["https://example.com/*"]);
});

/*
 * Product bug, in the two tests below: the stored list is never read back. It is
 * requested with an `undefined` default, and Chromium drops such keys from
 * storage.local.get.
 */
test("URL filter box still shows the stored patterns after a reload", async ({
  view,
  openView,
}) => {
  await openView(OPTIONS);

  const filter = view.getByRole("textbox", {
    name: /Only save matching addresses/,
  });

  await filter.fill("https://example.com/*");
  await filter.blur();
  await expect
    .poll(() =>
      view.evaluate(() => chrome.storage.local.get("tabitha.urlFilterList")),
    )
    .toEqual({ "tabitha.urlFilterList": ["https://example.com/*"] });

  await view.reload();
  await expect(view.getByRole("switch", { name: "Autosave" })).toBeVisible();

  test.fail();
  await expect(filter).toHaveValue("https://example.com/*");
});

test("URL filter still applies to saves after a reload", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta");
  await openView(OPTIONS);

  const pattern = "http://127.0.0.1/Alpha";
  const filter = view.getByRole("textbox", {
    name: /Only save matching addresses/,
  });

  await filter.fill(pattern);
  await filter.blur();
  await expect
    .poll(() =>
      view.evaluate(() => chrome.storage.local.get("tabitha.urlFilterList")),
    )
    .toEqual({ "tabitha.urlFilterList": [pattern] });
  // The pattern itself is good: the browser matches one of the two tabs with it.
  expect(
    await view.evaluate(
      async (url) => (await chrome.tabs.query({ url })).length,
      pattern,
    ),
  ).toBe(1);

  await openView();
  await expect(view.getByRole("link", { name: "Alpha" })).toBeVisible();
  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(view.getByRole("status")).toContainText("Session saved");

  test.fail();
  await expect(sessionRows(view)).toContainText("1 window · 1 tab");
});

test("out-of-range autosave numbers are clamped", async ({
  view,
  openView,
}) => {
  await openView(OPTIONS);
  await changeSettings(view, { autoSave: true, autoSaveReplace: false });

  const every = view.getByRole("spinbutton", { name: /Save every/ });
  const keep = view.getByRole("spinbutton", { name: /Autosaves to keep/ });

  for (const [input, typed, stored] of [
    [every, "0", "1"],
    [every, "99999", "1440"],
    [keep, "0", "1"],
    [keep, "99", "15"],
  ] as const) {
    await input.fill(typed);
    await input.blur();

    await expect(input).toHaveValue(stored);
  }

  await view.reload();

  await expect(every).toHaveValue("1440");
  await expect(keep).toHaveValue("15");
});
