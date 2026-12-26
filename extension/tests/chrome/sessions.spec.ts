import type browser from "webextension-polyfill";
import {
  changeSettings,
  expect,
  FULL_VIEW,
  openWindow,
  sessionRows,
  test,
  windowUrls,
} from "./fixtures";

declare const chrome: typeof browser;

test("shows the open tabs and saves them once", async ({
  view,
  server,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta", "Gamma");
  await openView();

  const current = view.getByRole("button", { name: /^Current session/ });
  const save = view.getByRole("button", { name: "Save", exact: true });

  // The view's own tab is an extension page, so it is not part of the session.
  await expect(current).toContainText("1 window · 3 tabs");
  await expect(view.getByRole("link")).toHaveText(["Alpha", "Beta", "Gamma"]);

  await openWindow(view, [server.url("Delta")]);

  await expect(current).toContainText("2 windows · 4 tabs");

  await save.click();

  await expect(view.getByRole("status")).toContainText("Session saved");
  await expect(sessionRows(view)).toHaveCount(1);
  await expect(sessionRows(view)).toContainText("2 windows · 4 tabs");
  await expect(save).toBeDisabled();

  await view.reload();

  await expect(sessionRows(view)).toContainText("2 windows · 4 tabs");
  await expect(save).toBeDisabled();
});

test("prompts for a title on save and renames, by keyboard", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await changeSettings(view, { doNotAskForTitle: false });

  await expect(view.getByRole("link", { name: "Alpha" })).toBeVisible();

  const dialog = view.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: "Session name" });

  await view.keyboard.press("s");

  await expect(dialog).toContainText("Save session");
  await expect(name).toBeFocused();

  await view.keyboard.type("Research");
  await view.keyboard.press("Enter");

  await expect(dialog).toBeHidden();
  await expect(sessionRows(view).getByRole("heading")).toHaveText("Research");
  // The new session is selected only once this shows.
  await expect(view.getByText(/^Saved /)).toBeVisible();

  await view.keyboard.press("r");

  await expect(dialog).toContainText("Rename session");
  await expect(name).toBeFocused();

  await view.keyboard.type("Reading list");
  await view.keyboard.press("Enter");

  await expect(sessionRows(view).getByRole("heading")).toHaveText(
    "Reading list",
  );

  await view.reload();

  await expect(sessionRows(view).getByRole("heading")).toHaveText(
    "Reading list",
  );
});

test("deletes after confirmation and undoes the delete", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta");
  await openView();
  await expect(view.getByRole("link")).toHaveText(["Alpha", "Beta"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();

  const rows = sessionRows(view);
  const dialog = view.getByRole("dialog");

  await expect(rows).toHaveCount(1);
  await rows.hover();
  await rows.getByRole("button", { name: "Delete session" }).click();

  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect(dialog).toBeHidden();
  await view.reload();
  await expect(rows).toHaveCount(1);

  await rows.hover();
  await rows.getByRole("button", { name: "Delete session" }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();

  await expect(rows).toHaveCount(0);
  await expect(
    view.getByText("You have not saved a session yet."),
  ).toBeVisible();

  await view.getByRole("button", { name: "Undo" }).click();

  await expect(view.getByRole("status")).toContainText("Session restored");
  await expect(rows).toContainText("1 window · 2 tabs");

  await view.reload();

  await expect(rows).toContainText("1 window · 2 tabs");
});

test("deleting all sessions clears another open view", async ({
  context,
  view,
  extensionUrl,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sessionRows(view)).toHaveCount(1);

  const other = await context.newPage();

  await other.goto(extensionUrl(FULL_VIEW));
  await expect(sessionRows(other)).toHaveCount(1);
  await sessionRows(other)
    .getByRole("button", { name: /1 window · 1 tab/ })
    .click();
  await expect(other.getByText(/^Saved /)).toBeVisible();

  await view.bringToFront();
  await view.keyboard.press("Control+k");
  await view.getByRole("combobox", { name: "Command" }).fill("Delete all");
  await view.keyboard.press("Enter");
  await view
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();

  await expect(sessionRows(view)).toHaveCount(0);
  await expect(sessionRows(other)).toHaveCount(0);
  await expect(other.getByText(/^Saved /)).toBeHidden();
});

test("search filters sessions by tab title", async ({
  view,
  openTabs,
  openView,
}) => {
  const [alpha] = await openTabs("Alpha");
  await openView();

  const rows = sessionRows(view);
  const save = view.getByRole("button", { name: "Save", exact: true });

  await expect(view.getByRole("link")).toHaveText(["Alpha"]);
  await save.click();
  await expect(rows).toHaveCount(1);

  await openTabs("Beta", "Gamma");
  await alpha!.close();
  await view.bringToFront();

  await expect(
    view.getByRole("button", { name: /^Current session/ }),
  ).toContainText("2 tabs");
  await save.click();
  await expect(rows).toHaveCount(2);

  const search = view.getByRole("textbox", {
    name: "Search sessions and tabs",
  });

  await view.keyboard.press("f");
  await expect(search).toBeFocused();
  await view.keyboard.type("alpha");

  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("1 window · 1 tab");

  // Only the address has the slash.
  await search.fill("/alpha");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("1 window · 1 tab");

  await search.fill("nothing like this");

  await expect(rows).toHaveCount(0);
  await expect(
    view.getByText("No session or tab matches “nothing like this”."),
  ).toBeVisible();
  await expect(
    view.getByText("No tab in this session matches “nothing like this”."),
  ).toBeVisible();

  await view.getByRole("button", { name: "Clear search" }).first().click();

  await expect(rows).toHaveCount(2);
});

test("command palette runs the chosen command", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await expect(view.getByRole("link", { name: "Alpha" })).toBeVisible();

  const palette = view.getByRole("combobox", { name: "Command" });

  await view.keyboard.press("Control+k");
  await expect(palette).toBeFocused();
  await view.keyboard.type("save current");

  await expect(view.getByRole("option")).toHaveText([/^Save current session/]);

  await view.keyboard.press("Enter");

  await expect(palette).toBeHidden();
  await expect(sessionRows(view)).toContainText("1 window · 1 tab");
});

test("removes a tab from a saved session", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta", "Gamma");
  await openView();

  const rows = sessionRows(view);
  const links = view.getByRole("link");

  await expect(links).toHaveText(["Alpha", "Beta", "Gamma"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();

  // Saving selects the new session, so the tab pane now shows the stored copy.
  await expect(view.getByText(/^Saved /)).toBeVisible();

  // last(): the window's list item contains the link too.
  const beta = view
    .getByRole("listitem")
    .filter({ has: view.getByRole("link", { name: "Beta" }) })
    .last();

  await beta.hover();
  await beta.getByRole("button", { name: "Remove from session" }).click();

  await expect(view.getByRole("status")).toContainText("Tab removed");
  await expect(links).toHaveText(["Alpha", "Gamma"]);
  await expect(rows).toContainText("1 window · 2 tabs");
  await expect(rows).toContainText("2 127.0.0.1");

  await view.reload();
  await rows.getByRole("button", { name: /1 window · 2 tabs/ }).click();

  await expect(view.getByText(/^Saved /)).toBeVisible();
  await expect(links).toHaveText(["Alpha", "Gamma"]);
});

test("Undo brings back a removed tab and window", async ({
  view,
  server,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta");
  await openView();
  await openWindow(view, [server.url("Gamma")]);

  const rows = sessionRows(view);
  const links = view.getByRole("link");
  const undo = view.getByRole("button", { name: "Undo" });

  await expect(links).toHaveText(["Alpha", "Beta", "Gamma"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(view.getByText(/^Saved /)).toBeVisible();

  // last(): the window's list item contains the link too.
  const beta = view
    .getByRole("listitem")
    .filter({ has: view.getByRole("link", { name: "Beta" }) })
    .last();

  await beta.hover();
  await beta.getByRole("button", { name: "Remove from session" }).click();
  await expect(links).toHaveText(["Alpha", "Gamma"]);
  await undo.click();

  await expect(view.getByRole("status")).toContainText("Tab restored");
  await expect(links).toHaveText(["Alpha", "Beta", "Gamma"]);
  await expect(rows).toContainText("2 windows · 3 tabs");
  await expect(rows).toContainText("3 127.0.0.1");

  const second = view.getByText("Window 2", { exact: true });

  await second.hover();
  // first(): the window's own button comes before its tabs' ones.
  await view
    .getByRole("listitem")
    .filter({ has: second })
    .getByRole("button", { name: "Remove from session" })
    .first()
    .click();

  await expect(view.getByRole("status")).toContainText("Window removed");
  await expect(view.getByRole("dialog")).toHaveCount(0);
  await expect(links).toHaveText(["Alpha", "Beta"]);
  await undo.click();

  await expect(view.getByRole("status")).toContainText("Window restored");

  await view.reload();
  await rows.getByRole("button", { name: /2 windows · 3 tabs/ }).click();

  await expect(view.getByText(/^Saved /)).toBeVisible();
  await expect(links).toHaveText(["Alpha", "Beta", "Gamma"]);
});

test("Undo leaves alone a session another view has changed", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta");
  await openView();

  const rows = sessionRows(view);
  const links = view.getByRole("link");

  await expect(links).toHaveText(["Alpha", "Beta"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(view.getByText(/^Saved /)).toBeVisible();

  // last(): the window's list item contains the link too.
  const beta = view
    .getByRole("listitem")
    .filter({ has: view.getByRole("link", { name: "Beta" }) })
    .last();

  await beta.hover();
  await beta.getByRole("button", { name: "Remove from session" }).click();
  await expect(view.getByRole("status")).toContainText("Tab removed");

  // Written without a message: the gap before another view's one arrives.
  await view.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("tabitha");

        request.onsuccess = () => {
          const tx = request.result.transaction(
            ["sessions", "summaries"],
            "readwrite",
          );

          for (const name of ["sessions", "summaries"]) {
            const store = tx.objectStore(name);

            store.getAll().onsuccess = (event) => {
              const [record] = (event.target as IDBRequest).result;

              store.put({ ...record, title: "Renamed elsewhere" });
            };
          }

          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await view.getByRole("button", { name: "Undo" }).click();

  await expect(view.getByRole("alert")).toContainText("Undo skipped");

  await view.reload();

  await expect(rows.getByRole("heading")).toHaveText("Renamed elsewhere");
  await expect(rows).toContainText("1 window · 1 tab");
});

test("asks before closing a window from the current session", async ({
  view,
  server,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await openWindow(view, [server.url("Beta"), server.url("Gamma")]);
  await view.bringToFront();

  const links = view.getByRole("link");
  const dialog = view.getByRole("dialog");
  const second = view.getByText("Window 2", { exact: true });
  const close = view
    .getByRole("listitem")
    .filter({ has: second })
    .getByRole("button", { name: "Close this window" });

  await expect(links).toHaveText(["Alpha", "Beta", "Gamma"]);
  await second.hover();
  await close.click();

  await expect(dialog).toContainText("Close window 2 and all its tabs?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(await windowUrls(view)).toHaveLength(2);

  await second.hover();
  await close.click();
  await dialog.getByRole("button", { name: "Close window" }).click();

  await expect(links).toHaveText(["Alpha"]);
  expect(await windowUrls(view)).toHaveLength(1);
});

test("Undo reopens a tab closed from the current session", async ({
  context,
  view,
  server,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta", "Gamma");
  await openView();
  await openWindow(view, [server.url("Delta")]);
  await view.bringToFront();

  const links = view.getByRole("link");
  const status = view.getByRole("status");
  const undo = view.getByRole("button", { name: "Undo" });
  const closeTab = async (name: string) => {
    // last(): the window's list item contains the link too.
    const row = view
      .getByRole("listitem")
      .filter({ has: view.getByRole("link", { name }) })
      .last();

    await row.hover();
    await row.getByRole("button", { name: "Close tab" }).click();
  };

  await expect(links).toHaveText(["Alpha", "Beta", "Gamma", "Delta"]);
  const before = await windowUrls(view);

  await closeTab("Beta");
  await expect(status).toContainText("Tab closed");
  await expect(links).toHaveText(["Alpha", "Gamma", "Delta"]);
  await undo.click();

  await expect(status).toContainText("Tab restored");
  await expect(links).toHaveText(["Alpha", "Beta", "Gamma", "Delta"]);
  expect(await windowUrls(view)).toEqual(before);

  // Its window closes with it.
  await closeTab("Delta");
  await expect(links).toHaveText(["Alpha", "Beta", "Gamma"]);
  expect(await windowUrls(view)).toHaveLength(1);
  await undo.click();

  await expect(links).toHaveText(["Alpha", "Beta", "Gamma", "Delta"]);
  await expect.poll(() => windowUrls(view)).toEqual(before);

  await context.serviceWorkers()[0]!.evaluate(() => {
    chrome.tabs.create = () => Promise.reject(new Error("refused"));
  });
  await closeTab("Beta");
  await expect(links).toHaveText(["Alpha", "Gamma", "Delta"]);
  await undo.click();

  await expect(view.getByRole("alert")).toContainText("Undo failed");
  await expect(links).toHaveText(["Alpha", "Gamma", "Delta"]);

  // No blank window stays behind when the tab's own window is gone.
  await closeTab("Delta");
  await expect(status).toContainText("Tab closed");
  await undo.click();

  await expect(view.getByRole("alert")).toContainText("Undo failed");
  await expect.poll(() => windowUrls(view)).toHaveLength(1);
});

test("refuses to save again while nothing changed", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);

  const save = view.getByRole("button", { name: "Save", exact: true });

  await save.click();
  await expect(sessionRows(view)).toHaveCount(1);
  await expect(save).toBeDisabled();

  // The key is not disabled along with the button.
  await view.keyboard.press("s");

  await expect(view.getByRole("alert")).toContainText(
    "Change a tab before saving again",
  );

  await view.reload();

  await expect(sessionRows(view)).toHaveCount(1);
});

test("refuses to save when no tab is open", async ({
  view,
  openTabs,
  openView,
}) => {
  const [alpha] = await openTabs("Alpha");
  await openView();
  // "0 tabs" also shows before the first read, so wait for a tab and close it.
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);
  await alpha!.close();

  await expect(
    view.getByRole("button", { name: /^Current session/ }),
  ).toContainText("0 windows · 0 tabs");

  await view.getByRole("button", { name: "Save", exact: true }).click();

  await expect(view.getByRole("alert")).toContainText(
    "Open a tab before saving",
  );
  await expect(sessionRows(view)).toHaveCount(0);
});

test("refuses to rename or delete the current session", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);

  await view.keyboard.press("r");

  await expect(view.getByRole("alert")).toContainText("Nothing to rename");
  await expect(view.getByRole("dialog")).toHaveCount(0);

  await view.keyboard.press("Delete");

  await expect(view.getByRole("alert")).toContainText("Nothing to delete");
  await expect(view.getByRole("dialog")).toHaveCount(0);
});

test("name prompt rejects bad names, and dismissing it saves nothing", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await changeSettings(view, { doNotAskForTitle: false });
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);

  const dialog = view.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: "Session name" });
  const confirm = dialog.getByRole("button", { name: "Save", exact: true });

  await view.keyboard.press("s");
  await expect(name).toBeFocused();

  await expect(dialog).toContainText("Use between 1 and 120 characters.");
  await expect(confirm).toBeDisabled();
  await view.keyboard.press("Enter");
  await expect(dialog).toBeVisible();

  await view.keyboard.type("<b>");

  await expect(dialog).toContainText("A session name cannot contain < or >.");
  await expect(confirm).toBeDisabled();
  await view.keyboard.press("Enter");
  await expect(dialog).toBeVisible();

  await view.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await view.keyboard.press("s");
  await expect(name).toBeFocused();
  await view.keyboard.type("Dropped");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // A later save landing alone shows the dismissed prompts saved nothing.
  await view.keyboard.press("s");
  await expect(name).toBeFocused();
  await view.keyboard.type("Kept");
  await view.keyboard.press("Enter");

  const headings = sessionRows(view).getByRole("heading");

  await expect(headings).toHaveText(["Kept"]);
  await expect(view.getByText(/^Saved /)).toBeVisible();

  await view.keyboard.press("r");
  await expect(name).toBeFocused();
  await view.keyboard.type("Renamed");
  await view.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await view.reload();

  await expect(headings).toHaveText(["Kept"]);
});

test("command palette with no match runs nothing", async ({
  view,
  openView,
}) => {
  await openView();

  const palette = view.getByRole("combobox", { name: "Command" });

  await view.keyboard.press("Control+k");
  await expect(palette).toBeFocused();
  await view.keyboard.type("zzz");

  await expect(view.getByText("No command matches “zzz”.")).toBeVisible();
  await expect(view.getByRole("option")).toHaveCount(0);

  await view.keyboard.press("Enter");
  await expect(palette).toBeVisible();

  await view.keyboard.press("Escape");
  await expect(palette).toBeHidden();
});

test("ignores shortcuts while typing and behind a dialog", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  // With the prompt on, a save that slipped through would show a dialog at once.
  await changeSettings(view, { doNotAskForTitle: false });
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);

  const dialog = view.getByRole("dialog");
  const rows = sessionRows(view);

  await view.keyboard.press("s");
  await expect(dialog).toBeVisible();
  await view.keyboard.type("Kept");
  await view.keyboard.press("Enter");
  await expect(rows.getByRole("heading")).toHaveText(["Kept"]);
  await expect(view.getByText(/^Saved /)).toBeVisible();

  const search = view.getByRole("textbox", {
    name: "Search sessions and tabs",
  });

  await search.click();
  await view.keyboard.type("srcde");
  await view.keyboard.press("Delete");

  await expect(search).toHaveValue("srcde");
  await expect(dialog).toHaveCount(0);

  await view.keyboard.press("Escape");
  await expect(search).toHaveValue("");

  // The same key works once the box is left.
  await view.keyboard.press("Delete");
  await expect(dialog).toContainText("Delete “Kept”?");

  for (const key of ["s", "r", "c", "f"]) await view.keyboard.press(key);

  await expect(dialog).toHaveCount(1);
  await expect(dialog).toContainText("Delete “Kept”?");
  await expect(search).not.toBeFocused();

  await view.keyboard.press("Escape");

  await expect(dialog).toBeHidden();
  // "c" would have switched to the current session.
  await expect(view.getByText(/^Saved /)).toBeVisible();
  await expect(rows).toHaveCount(1);
});

test("leaves pinned tabs out of a saved session", async ({
  view,
  server,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha", "Beta");
  await openView();

  const links = view.getByRole("link");

  await expect(links).toHaveText(["Alpha", "Beta"]);

  await view.evaluate(async (url) => {
    const tabs = await chrome.tabs.query({});
    const beta = tabs.find((tab) => tab.url === url)!;

    await chrome.tabs.update(beta.id!, { pinned: true });
  }, server.url("Beta"));

  await expect(links).toHaveText(["Alpha"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(view.getByText(/^Saved /)).toBeVisible();
  await expect(sessionRows(view)).toContainText("1 window · 1 tab");
  await expect(links).toHaveText(["Alpha"]);

  // Beta is still open: turning the setting off brings it back.
  await changeSettings(view, { excludePinned: false });
  await expect(links).toHaveText(["Beta", "Alpha"]);
});

test("a tag created on a session shows its colour in the list and the pane", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await expect(view.getByRole("link", { name: "Alpha" })).toBeVisible();
  await view.getByRole("button", { name: "Save", exact: true }).click();

  const row = sessionRows(view);
  const dialog = view.getByRole("dialog");
  const tags = () =>
    view.evaluate(
      async () =>
        (await chrome.storage.local.get("tabitha.tags"))["tabitha.tags"],
    );

  await row.hover();
  await row.getByRole("button", { name: "Add tag" }).click();
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await expect(dialog.locator('input[type="color"]')).toHaveCount(0);
  await dialog.getByRole("textbox", { name: "Name" }).fill("Work");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(row).toContainText("Work");
  await expect.poll(tags).toEqual({ Work: expect.any(Number) });

  const created = await tags();
  const pane = view.locator("p .tag-color");

  await expect(pane).toHaveText("Work");
  await expect(pane).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  // Typing the name of an existing tag uses that tag instead of recolouring it.
  await row.hover();
  await row.getByRole("button", { name: "Change tag" }).click();
  await dialog.getByRole("combobox").selectOption("New tag…");
  await dialog.getByRole("textbox", { name: "Name" }).fill("Work");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(dialog).toBeHidden();
  await expect(row).toContainText("Work");
  expect(await tags()).toEqual(created);
});

test("a session whose tag has no saved colour shows the accent", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await expect(view.getByRole("link", { name: "Alpha" })).toBeVisible();
  await view.getByRole("button", { name: "Save", exact: true }).click();

  const row = sessionRows(view);
  const dialog = view.getByRole("dialog");

  await row.hover();
  await row.getByRole("button", { name: "Add tag" }).click();
  // Also the name of a property every object inherits.
  await dialog.getByRole("textbox", { name: "Name" }).fill("constructor");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(row).toContainText("constructor");

  // As after importing a backup: its tags are not added to the settings.
  await changeSettings(view, { tags: {} });
  await expect(row).toContainText("constructor");

  const accent = await view.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("i"));

    probe.style.color = "hsl(var(--accent))";

    return getComputedStyle(probe).color;
  });

  await expect(row.locator("span").first()).toHaveCSS(
    "background-color",
    accent,
  );
});
