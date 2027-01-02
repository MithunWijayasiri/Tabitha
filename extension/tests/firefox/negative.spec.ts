import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { By, Key } from "selenium-webdriver";
import {
  currentSessionCard,
  dialogButton,
  dialogInput,
  expect,
  exportButton,
  fileInput,
  FULL_VIEW,
  OPTIONS,
  saveButton,
  searchInput,
  test,
  type App,
} from "./fixtures";

const TAB_LINKS = 'li a[target="_blank"]';

/** Error toasts and status-bar errors. */
const alerts = async (app: App) => (await app.texts('[role="alert"]')).join();
const statuses = async (app: App) =>
  (await app.texts('[role="status"]')).join();
const openDialogs = (app: App) =>
  app.run<number>("return document.querySelectorAll('dialog[open]').length");

test("saving unchanged tabs again is refused", async ({ app }) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.waitForCurrentSession(1);

  await app.press("s");
  await expect.poll(() => app.sessionTitles()).toHaveLength(1);
  await expect
    .poll(async () => (await app.find(saveButton)).isEnabled())
    .toBe(false);

  await app.press("s");

  await expect
    .poll(() => alerts(app))
    .toContain("Change a tab before saving again");
  expect(await app.sessionTitles()).toHaveLength(1);
});

test("the current session cannot be renamed or deleted", async ({ app }) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");
  await app.click(currentSessionCard);

  await app.press("r");
  await expect.poll(() => alerts(app)).toContain("Nothing to rename");
  expect(await openDialogs(app)).toBe(0);

  await app.press(Key.DELETE);
  await expect.poll(() => alerts(app)).toContain("Nothing to delete");
  expect(await openDialogs(app)).toBe(0);
  expect(await app.sessionTitles()).toEqual(["Work"]);
});

test("the name prompt refuses empty and <> names, and dismissing it saves nothing", async ({
  app,
}) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.setSettings({ doNotAskForTitle: false });
  await app.waitForCurrentSession(1);

  const message = () => app.texts("dialog[open] p");
  const submit = () => app.find(dialogButton("Save"));

  await app.click(saveButton);

  const input = await app.find(dialogInput);

  await expect.poll(message).toEqual(["Use between 1 and 120 characters."]);
  expect(await (await submit()).isEnabled()).toBe(false);

  await input.sendKeys(Key.ENTER);
  expect(await openDialogs(app)).toBe(1);

  await input.sendKeys("<b>");
  await expect.poll(message).toEqual(["A session name cannot contain < or >."]);
  expect(await (await submit()).isEnabled()).toBe(false);

  await input.sendKeys(Key.ENTER);
  expect(await openDialogs(app)).toBe(1);

  await input.sendKeys(Key.ESCAPE);
  await expect.poll(() => openDialogs(app)).toBe(0);

  // Writes are queued in order: a save from the refused or dismissed prompt would be listed too.
  await app.saveSession("Real");
  expect(await app.sessionTitles()).toEqual(["Real"]);
});

test("cancelling the delete confirmation keeps the session", async ({
  app,
}) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");

  await app.rowAction("Work", "Delete session");
  await app.click(dialogButton("Cancel"));
  await expect.poll(() => openDialogs(app)).toBe(0);

  // Writes are queued in order: a delete would have run before this duplicate.
  const input = await app.openPalette();

  await input.sendKeys("duplicate");
  await input.sendKeys(Key.ENTER);

  await expect.poll(() => app.sessionTitles()).toEqual(["Work (copy)", "Work"]);
});

test("a search with no match says so", async ({ app }) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");

  await (await app.find(searchInput)).sendKeys("zzz");

  await expect
    .poll(() => app.texts("p"))
    .toEqual(
      expect.arrayContaining([
        "No session or tab matches “zzz”.",
        "No tab in this session matches “zzz”.",
      ]),
    );
  expect(await app.sessionTitles()).toEqual([]);
});

test("a command search with no match runs nothing", async ({ app }) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);

  const input = await app.openPalette();

  await input.sendKeys("zzz");
  await expect
    .poll(() => app.texts("dialog[open] p"))
    .toEqual(["No command matches “zzz”."]);
  expect(await app.texts('[role="option"]')).toEqual([]);

  // The key handler is synchronous: a command run would have closed the palette.
  await input.sendKeys(Key.ENTER);
  expect(await openDialogs(app)).toBe(1);
});

test("shortcuts are ignored while typing in the search box", async ({
  app,
}) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.waitForCurrentSession(1);

  const search = await app.find(searchInput);

  // A handled shortcut calls preventDefault: the letters would never reach the box.
  await search.sendKeys("s", "r");
  expect(await search.getAttribute("value")).toBe("sr");

  await search.sendKeys(Key.ESCAPE);
  await app.press("s");

  // Had the typed "s" saved, this one would be refused as unchanged.
  await expect.poll(() => statuses(app)).toContain("Session saved");
  expect(await app.sessionTitles()).toHaveLength(1);
});

test("shortcuts are ignored while a confirmation is open", async ({ app }) => {
  await app.openPages("Alpha");
  const page = await app.driver.getWindowHandle();
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");
  await app.setSettings({ doNotAskForTitle: true });

  // A changed tab set, so that "s" would have something to save.
  await app.addTab(page, "Beta");
  await app.waitForCurrentSession(2);

  await app.rowAction("Work", "Delete session");
  await app.find(dialogButton("Cancel"));
  await app.press("s");
  await app.press("c");
  await app.click(dialogButton("Cancel"));
  await expect.poll(() => openDialogs(app)).toBe(0);

  // "c" did not move the selection to the current session.
  expect(await app.texts(TAB_LINKS)).toEqual(["Alpha"]);

  await app.addTab(page, "Gamma");
  await app.waitForCurrentSession(3);
  await app.press("s");

  // Writes are queued in order: a session saved by the first "s" would be listed too.
  await expect
    .poll(() => app.texts("li .facts"))
    .toEqual([
      expect.stringMatching(/\b3 tabs\b/),
      expect.stringMatching(/\b1 tab\b/),
    ]);
});

test("exporting with no sessions downloads nothing", async ({ app }) => {
  mkdirSync(app.downloadDir, { recursive: true });
  await app.openExtension(`${OPTIONS}#backup`);

  await app.click(exportButton);

  await expect.poll(() => alerts(app)).toContain("Nothing to export");
  expect(readdirSync(app.downloadDir)).toEqual([]);
});

test("bad and repeated imports add nothing", async ({ app }, testInfo) => {
  test.skip(!process.env.CI, "endpoint security can block file imports");

  const file = (name: string, content: string) => {
    const target = testInfo.outputPath(name);

    writeFileSync(target, content);

    return target;
  };

  const corrupt = file("corrupt.json", "{ not json");
  const badTab = file(
    "bad-tab.json",
    JSON.stringify({
      tabitha: 2,
      tags: {},
      sessions: [
        { id: "a", title: "b", dateSaved: 1, windows: [{ tabs: [null] }] },
      ],
    }),
  );
  const valid = file(
    "valid.json",
    JSON.stringify({
      tabitha: 2,
      tags: {},
      sessions: [
        {
          id: "cda86272-8ac1-4185-a8b9-0b3b5ccf3cf7",
          title: "Imported",
          windows: [{ id: 1, tabs: [{ url: app.server.url("Alpha") }] }],
          windowsNumber: 1,
          tabsNumber: 1,
          dateSaved: 1234,
          dateModified: 1234,
        },
      ],
    }),
  );

  const view = await app.openExtension(FULL_VIEW);
  await app.openExtension(`${OPTIONS}#backup`);

  const choose = (target: string) =>
    app.driver.findElement(fileInput).sendKeys(target);

  await app.find(exportButton);

  for (const bad of [corrupt, badTab]) {
    await choose(bad);
    await expect.poll(() => alerts(app)).toContain("not a Tabitha backup");

    // Cleared, so the next file cannot pass on this one's message.
    await app.click(By.css('[aria-label="Dismiss"]'));
    await expect.poll(() => alerts(app)).toBe("");
  }

  await choose(valid);
  await expect.poll(() => statuses(app)).toContain("Imported 1, skipped 0");

  await choose(valid);
  await expect.poll(() => statuses(app)).toContain("Imported 0, skipped 1");

  // Imports are queued in order: anything the bad files added would be listed too.
  await app.driver.switchTo().window(view);
  await expect.poll(() => app.sessionTitles()).toEqual(["Imported"]);

  await app.driver.navigate().refresh();
  await expect.poll(() => app.sessionTitles()).toEqual(["Imported"]);
});

test("an invalid URL filter is not stored", async ({ app }) => {
  await app.openExtension(`${OPTIONS}#saving`);

  const filter = await app.find(By.css('textarea[name="filter-list"]'));
  const value = () => filter.getAttribute("value");
  await filter.sendKeys("example.com", Key.TAB);
  // The rejected text is reverted by the same handler that would have stored it.
  await expect.poll(value).toBe("");
  expect(await app.getSetting("urlFilterList")).toBeNull();

  await filter.sendKeys("http://127.0.0.1/*", Key.TAB);
  await expect
    .poll(() => app.getSetting("urlFilterList"))
    .toEqual(["http://127.0.0.1/*"]);

  // Typed over the selection: clear() would commit an empty value first.
  await filter.sendKeys(Key.chord(Key.CONTROL, "a"), "not a pattern", Key.TAB);
  await expect.poll(value).toBe("http://127.0.0.1/*");
  expect(await app.getSetting("urlFilterList")).toEqual(["http://127.0.0.1/*"]);
});

/* Known product bug: the pattern passes handleFilterListChange, then `tabs.query` rejects it,
   so the current session reads as empty and nothing can be saved. */
test("a filter pattern Firefox rejects is not stored", async ({ app }) => {
  await app.openExtension(`${OPTIONS}#saving`);

  const filter = await app.find(By.css('textarea[name="filter-list"]'));

  await filter.sendKeys("https:///x", Key.TAB);

  const stored = await app.getSetting("urlFilterList");

  // Only this expectation is allowed to fail: anything broken above still reports.
  test.fail();
  expect(stored).toBeNull();
});

test("with autosave off the alarm saves nothing", async ({ app }) => {
  await app.openPages("Alpha");
  const page = await app.driver.getWindowHandle();
  const view = await app.openExtension(FULL_VIEW);
  await app.openExtension(`${OPTIONS}#saving`);
  // Keeping several: a wrong save would otherwise be pruned by the later one.
  await app.setSettings({ autoSaveReplace: false });

  await app.fireAutosave();
  await app.settleAutosave(null);

  await app.addTab(page, "Beta");
  await app.enableAutosave();
  await app.fireAutosave();

  await app.driver.switchTo().window(view);
  await expect
    .poll(() => app.texts("li .facts"))
    .toEqual([expect.stringMatching(/\b2 tabs\b/)]);
});

test("unchanged tabs make no second autosave", async ({ app }) => {
  await app.openPages("Alpha");
  const page = await app.driver.getWindowHandle();
  const view = await app.openExtension(FULL_VIEW);
  const options = await app.openExtension(`${OPTIONS}#saving`);
  await app.setSettings({ autoSaveReplace: false });
  await app.enableAutosave();

  await app.fireAutosave();
  await app.driver.switchTo().window(view);
  await expect.poll(() => app.sessionTitles()).toEqual(["Autosave"]);

  await app.driver.switchTo().window(options);
  await app.fireAutosave();
  // Or the tab opened next could be read by this alarm instead of the following one.
  await app.settleAutosave(15);

  await app.addTab(page, "Beta");
  await app.fireAutosave();

  // Alarms are handled in order: a save for the second one would be listed too.
  await app.driver.switchTo().window(view);
  await expect
    .poll(() => app.texts("li .facts"))
    .toEqual([
      expect.stringMatching(/\b2 tabs\b/),
      expect.stringMatching(/\b1 tab\b/),
    ]);
});

test("a discarded stub without a url stays put", async ({ app }) => {
  const page = await app.driver.getWindowHandle();
  const stub = await app.openExtension("discarded/index.html?title=Gamma");
  const location = await app.driver.getCurrentUrl();

  // Returning to the tab is what restores a stub.
  await app.driver.switchTo().window(page);
  await app.driver.switchTo().window(stub);
  await expect
    .poll(() => app.run("return document.visibilityState"))
    .toBe("visible");

  expect(
    await app.run(
      "return [document.onvisibilitychange, document.title, location.href]",
    ),
  ).toEqual([null, "", location]);

  // Control: with a url the same page does redirect.
  await app.openExtension(
    `discarded/index.html?url=${encodeURIComponent(app.server.url("Gamma"))}`,
  );
  await expect
    .poll(() => app.driver.getCurrentUrl())
    .toBe(app.server.url("Gamma"));
});
