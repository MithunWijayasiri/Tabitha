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

  await expect(heading).toHaveText("General");
  await expect(link("General")).toHaveAttribute("aria-current", "page");

  for (const [name, hash] of [
    ["Saving", "saving"],
    ["Appearance", "appearance"],
    ["Tags", "tags"],
    ["Backup & reset", "backup"],
    ["Shortcuts", "keyboard-shortcuts"],
    ["About", "about"],
    ["General", "general"],
  ] as const) {
    await link(name).click();

    await expect(view).toHaveURL(extensionUrl(`${OPTIONS}#${hash}`));
    await expect(heading).toHaveText(name);
    await expect(link(name)).toHaveAttribute("aria-current", "page");
  }

  await openView(`${OPTIONS}#backup`);
  await view.reload();

  await expect(heading).toHaveText("Backup & reset");
});

test("settings persist across a reload", async ({ view, openView }) => {
  await openView(`${OPTIONS}#saving`);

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
    "General",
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
  await expect(heading).toHaveText("General");
});

test("URL filter input that matches no pattern is not stored", async ({
  view,
  openView,
}) => {
  await openView(`${OPTIONS}#saving`);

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
  await openView(`${OPTIONS}#saving`);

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
  await openView(`${OPTIONS}#saving`);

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
  await openView(`${OPTIONS}#saving`);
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

test("each new tag gets its own colour, adjusted to the theme", async ({
  view,
  openView,
}) => {
  await openView(`${OPTIONS}#tags`);

  const name = view.getByRole("textbox", { name: "New tag name" });
  const add = view.getByRole("button", { name: "Add tag" });
  const colors = () =>
    view.locator("main .tag-color").evaluateAll((tags) =>
      tags.map((tag) => {
        const { backgroundColor, color } = getComputedStyle(tag);

        return `${color} on ${backgroundColor}`;
      }),
    );
  const stored = () =>
    view.evaluate(
      async () =>
        (await chrome.storage.local.get("tabitha.tags"))["tabitha.tags"],
    );

  await expect(add).toBeDisabled();

  for (const tag of ["Work", "Home"]) {
    await name.fill(tag);
    await add.click();
    await expect(name).toHaveValue("");
  }

  await expect(view.locator('main input[type="color"]')).toHaveCount(0);

  const before = await colors();

  expect(new Set(before).size).toBe(2);

  await view.getByRole("button", { name: /theme$/ }).click();
  await expect
    .poll(async () =>
      (await colors()).filter((color) => before.includes(color)),
    )
    .toEqual([]);
  expect(new Set(await colors()).size).toBe(2);

  // A name already in use is refused and keeps its colour.
  const tags = await stored();

  await name.fill("Work");
  await add.click();
  await expect(view.getByRole("alert")).toContainText("already exists");
  expect(await stored()).toEqual(tags);
});

// Chromium only: Firefox's storage.local drops a "__proto__" key.
test("a tag renamed to __proto__ stays listed", async ({ view, openView }) => {
  await openView(`${OPTIONS}#tags`);

  const name = view.getByRole("textbox", { name: "Tag name", exact: true });

  await view.getByRole("textbox", { name: "New tag name" }).fill("Work");
  await view.getByRole("button", { name: "Add tag" }).click();
  await name.fill("__proto__");
  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    view.getByRole("button", { name: "Save", exact: true }),
  ).toHaveCount(0);

  await view.reload();
  await expect(name).toHaveValue("__proto__");
});

test("accent swatches all differ, and Default undoes a pick", async ({
  view,
  openView,
}) => {
  await openView(`${OPTIONS}#appearance`);

  const swatches = view.getByRole("button", { name: /accent colour$/ });
  const colors = await swatches.evaluateAll((buttons) =>
    buttons.map((button) => getComputedStyle(button).backgroundColor),
  );
  const accent = () =>
    view.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--accent"),
    );
  const initial = await accent();

  expect(colors.length).toBeGreaterThan(1);
  expect(new Set(colors).size).toBe(colors.length);

  const purple = view.getByRole("button", { name: "Use purple accent colour" });

  await purple.click();
  await expect(purple).toHaveAttribute("aria-pressed", "true");
  await expect.poll(accent).not.toBe(initial);

  await view.getByRole("button", { name: "Use default accent colour" }).click();
  await expect(purple).toHaveAttribute("aria-pressed", "false");
  await expect.poll(accent).toBe(initial);
});

test("a # code sets a custom accent, anything else is refused", async ({
  view,
  openView,
}) => {
  await openView(`${OPTIONS}#appearance`);

  const code = view.getByRole("textbox", { name: "Custom colour code" });
  const stored = () =>
    view.evaluate(
      async () =>
        (await chrome.storage.local.get("tabitha.accentColor"))[
          "tabitha.accentColor"
        ] ?? null,
    );
  const enter = async (value: string) => {
    await code.fill(value);
    await code.press("Enter");
  };

  await enter("#12zz9f");
  await expect(view.getByRole("alert")).toContainText("Enter a colour code");
  await expect(code).toHaveValue("");
  expect(await stored()).toBeNull();

  // The # is optional.
  await enter("12AB9F");
  await expect(code).toHaveValue("#12ab9f");
  await expect.poll(stored).toBe("#12ab9f");

  // Too long is refused as well, not cut to a code that fits.
  for (const refused of ["#fff", "#3c79be80"]) {
    await enter(refused);
    await expect(code).toHaveValue("#12ab9f");
    expect(await stored()).toBe("#12ab9f");
  }

  await view.reload();
  await expect(code).toHaveValue("#12ab9f");

  await enter("");
  await expect.poll(stored).toBe("");
  await expect(
    view.getByRole("button", { name: "Use default accent colour" }),
  ).toHaveAttribute("aria-pressed", "true");
});
