import { By, Key } from "selenium-webdriver";
import {
  currentSessionCard,
  dialogButton,
  dialogInput,
  expect,
  FULL_VIEW,
  saveButton,
  searchInput,
  sessionRow,
  test,
} from "./fixtures";

const TAB_LINKS = 'li a[target="_blank"]';

test("current session lists the open tabs and Save records them", async ({
  app,
}) => {
  await app.openPages("Alpha", "Beta");
  await app.driver.switchTo().newWindow("window");
  await app.openPages("Gamma");
  await app.openExtension(FULL_VIEW);

  const card = await app.find(currentSessionCard);

  await expect.poll(() => card.getText()).toMatch(/2 windows\s*·\s*3 tabs/i);
  await expect
    .poll(async () => (await app.texts(TAB_LINKS)).sort())
    .toEqual(["Alpha", "Beta", "Gamma"]);
  expect(await app.sessionTitles()).toEqual([]);

  await app.click(saveButton);

  await expect
    .poll(() => app.texts("li .facts"))
    .toEqual([expect.stringMatching(/^2 windows ?· ?3 tabs/)]);
  await expect
    .poll(async () => (await app.find(saveButton)).isEnabled())
    .toBe(false);
});

test("pinned tabs are left out of a save", async ({ app }) => {
  await app.openPages("Alpha", "Beta");
  await app.openExtension(FULL_VIEW);
  await app.waitForCurrentSession(2);

  await app.run(
    `return browser.tabs.query({ title: "Alpha" })
       .then(([tab]) => browser.tabs.update(tab.id, { pinned: true }))`,
  );
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Beta"]);
  await app.saveSession("Work");
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Beta"]);

  // With the setting off the pinned tab counts again: the pin is what left it out.
  await app.setSettings({ excludePinned: false });
  await app.driver.navigate().refresh();
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha", "Beta"]);
  await expect
    .poll(() => app.texts("li .facts"))
    .toEqual([expect.stringMatching(/\b1 tab\b/)]);
});

test("Save prompts for a title and R renames the session", async ({ app }) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.setSettings({ doNotAskForTitle: false });
  await app.waitForCurrentSession(1);

  await app.press("s");
  await app.submitTitle("Work");
  await app.waitForSelected("Work");

  // The new session is the selection, so R renames it.
  await app.press("r");
  await app.submitTitle("Personal");
  await expect.poll(() => app.sessionTitles()).toEqual(["Personal"]);

  await app.driver.navigate().refresh();
  await expect.poll(() => app.sessionTitles()).toEqual(["Personal"]);
});

test("deleting asks to confirm and Undo brings the session back", async ({
  app,
}) => {
  await app.openPages("Alpha");
  const page = await app.driver.getWindowHandle();
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");
  // The current session now differs from the saved one, so the detail pane tells them apart.
  await app.addTab(page, "Beta");
  await app.waitForCurrentSession(2);

  await app.rowAction("Work", "Delete session");
  await expect
    .poll(() => app.texts("dialog[open] p"))
    .toEqual(["Delete “Work”?"]);
  await app.click(dialogButton("Delete"));
  await expect.poll(() => app.sessionTitles()).toEqual([]);
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha", "Beta"]);

  await app.click(By.xpath('//footer//button[normalize-space()="Undo"]'));
  await expect.poll(() => app.sessionTitles()).toEqual(["Work"]);
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha"]);
});

test("deleting all sessions clears another open view", async ({ app }) => {
  await app.openPages("Alpha");
  const view = await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");

  const other = await app.openExtension(FULL_VIEW);
  await expect.poll(() => app.sessionTitles()).toEqual(["Work"]);
  await app.click(sessionRow("Work"));
  await app.waitForSelected("Work");

  await app.driver.switchTo().window(view);
  const palette = await app.openPalette();
  await palette.sendKeys("Delete all");
  // Separate call: in one batch, Enter runs the first command before the filter applies.
  await palette.sendKeys(Key.ENTER);
  await app.click(dialogButton("Delete"));
  await expect.poll(() => app.sessionTitles()).toEqual([]);

  await app.driver.switchTo().window(other);
  await expect.poll(() => app.sessionTitles()).toEqual([]);
  await expect.poll(() => app.texts("h2:has(+ p)")).not.toEqual(["Work"]);
});

test("search filters sessions by tab title", async ({ app }) => {
  await app.openPages("Alpha");
  const page = await app.driver.getWindowHandle();
  const view = await app.openExtension(FULL_VIEW);
  await app.saveSession("First");

  await app.driver.switchTo().window(page);
  await app.openPages("Beta");
  await app.driver.switchTo().window(view);
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha"]);
  await app.click(currentSessionCard);
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Beta"]);
  await app.saveSession("Second");

  const search = await app.find(searchInput);

  await search.sendKeys("alpha");
  await expect.poll(() => app.sessionTitles()).toEqual(["First"]);

  await app.click(By.css('button[aria-label="Clear search"]'));
  await expect.poll(() => app.sessionTitles()).toEqual(["Second", "First"]);

  // Only the address has the slash.
  await search.sendKeys("/Beta");
  await expect.poll(() => app.sessionTitles()).toEqual(["Second"]);
});

test("Ctrl+K runs a command from the palette", async ({ app }) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");

  const input = await app.openPalette();

  await input.sendKeys("duplicate");
  await expect
    .poll(() => app.texts('[role="option"]'))
    .toEqual(["Duplicate selected session"]);
  await input.sendKeys(Key.ENTER);

  await expect.poll(() => app.sessionTitles()).toEqual(["Work (copy)", "Work"]);
});

test("a tab can be removed from a saved session", async ({ app }) => {
  await app.openPages("Alpha", "Beta");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha", "Beta"]);

  const alpha = '//li[a[normalize-space()="Alpha"]]';

  await app.hover(By.xpath(alpha));
  await app.click(
    By.xpath(`${alpha}//button[@aria-label="Remove from session"]`),
  );

  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Beta"]);
  await expect
    .poll(() => app.texts("li .facts"))
    .toEqual([expect.stringMatching(/^1 window ?· ?1 tab\b/)]);
  // The last chip is the saved row's: the current session card comes first.
  await expect
    .poll(async () => (await app.texts(".chip")).at(-1))
    .toBe("1 127.0.0.1");

  await app.driver.navigate().refresh();
  await app.click(sessionRow("Work"));
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Beta"]);
});

const windowButton = (name: string) =>
  By.xpath(`//button[normalize-space()="${name}"]`);

/** The window's own button: its tabs' ones are outside the header. */
const windowAction = (name: string, action: string) =>
  By.xpath(
    `//div[button[normalize-space()="${name}"]]//button[@aria-label="${action}"]`,
  );

const undoButton = By.xpath('//footer//button[normalize-space()="Undo"]');

test("Undo brings back a removed tab and window", async ({ app }) => {
  await app.openPages("Alpha", "Beta");
  await app.openExtension(FULL_VIEW);
  await app.run(
    `return browser.windows.create({ url: arguments[0] }).then(() => true)`,
    app.server.url("Gamma"),
  );
  await app.waitForCurrentSession(3);
  await app.saveSession("Work");

  const all = ["Alpha", "Beta", "Gamma"];
  const alpha = '//li[a[normalize-space()="Alpha"]]';

  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(all);
  await app.hover(By.xpath(alpha));
  await app.click(
    By.xpath(`${alpha}//button[@aria-label="Remove from session"]`),
  );
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Beta", "Gamma"]);
  await app.click(undoButton);
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(all);

  await app.hover(windowButton("Window 2"));
  await app.click(windowAction("Window 2", "Remove from session"));
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha", "Beta"]);
  await expect.poll(() => app.texts("dialog[open]")).toEqual([]);
  await app.click(undoButton);
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(all);

  await app.driver.navigate().refresh();
  await app.click(sessionRow("Work"));
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(all);
});

test("Undo leaves alone a session another view has changed", async ({
  app,
}) => {
  await app.openPages("Alpha", "Beta");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha", "Beta"]);

  const alpha = '//li[a[normalize-space()="Alpha"]]';

  await app.hover(By.xpath(alpha));
  await app.click(
    By.xpath(`${alpha}//button[@aria-label="Remove from session"]`),
  );
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Beta"]);
  await app.find(undoButton);

  // Written without a message: the gap before another view's one arrives.
  await app.run(
    `return new Promise((resolve, reject) => {
       const request = indexedDB.open("tabitha");

       request.onsuccess = () => {
         const tx = request.result.transaction(
           ["sessions", "summaries"], "readwrite");

         for (const name of ["sessions", "summaries"]) {
           const store = tx.objectStore(name);

           store.getAll().onsuccess = ({ target }) =>
             store.put({ ...target.result[0], title: "Renamed elsewhere" });
         }

         tx.oncomplete = () => resolve(true);
         tx.onerror = () => reject(tx.error);
       };
     })`,
  );
  await app.click(undoButton);
  await expect
    .poll(async () => (await app.texts('[role="alert"]')).join())
    .toContain("Undo skipped");

  await app.driver.navigate().refresh();
  await expect.poll(() => app.sessionTitles()).toEqual(["Renamed elsewhere"]);
  await app.click(sessionRow("Renamed elsewhere"));
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Beta"]);
});

test("closing a window from the current session asks first", async ({
  app,
}) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.run(
    `return browser.windows.create({ url: JSON.parse(arguments[0]) })
       .then(() => true)`,
    JSON.stringify([app.server.url("Beta"), app.server.url("Gamma")]),
  );
  await app.waitForCurrentSession(3);

  await app.hover(windowButton("Window 2"));
  await app.click(windowAction("Window 2", "Close this window"));
  await expect
    .poll(() => app.texts("dialog[open] p"))
    .toEqual(["Close window 2 and all its tabs?"]);
  await app.click(dialogButton("Cancel"));
  await expect.poll(() => app.texts("dialog[open]")).toEqual([]);
  expect(await app.windows()).toHaveLength(2);

  // WebDriver sends no move to where its pointer already is, so leave first.
  await app.hover(currentSessionCard);
  await app.hover(windowButton("Window 2"));
  await app.click(windowAction("Window 2", "Close this window"));
  await app.click(dialogButton("Close window"));
  await expect.poll(async () => (await app.windows()).length).toBe(1);
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha"]);
});

test("Undo reopens a tab closed from the current session", async ({ app }) => {
  await app.openPages("Alpha", "Beta", "Gamma");
  await app.openExtension(FULL_VIEW);
  await app.run(
    `return browser.windows.create({ url: arguments[0] }).then(() => true)`,
    app.server.url("Delta"),
  );
  await app.waitForCurrentSession(4);

  const urls = async () =>
    (await app.windows()).map(({ tabs }) => tabs.map(({ url }) => url));
  const closeTab = async (name: string) => {
    const row = `//li[a[normalize-space()="${name}"]]`;

    await app.hover(By.xpath(row));
    await app.click(By.xpath(`${row}//button[@aria-label="Close tab"]`));
  };
  const status = async () => (await app.texts('footer [role="status"]')).join();
  const all = ["Alpha", "Beta", "Gamma", "Delta"];

  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(all);
  const before = await urls();

  await closeTab("Beta");
  await expect.poll(status).toContain("Tab closed");
  await expect
    .poll(() => app.texts(TAB_LINKS))
    .toEqual(["Alpha", "Gamma", "Delta"]);
  await app.click(undoButton);
  await expect.poll(status).toContain("Tab restored");
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(all);
  expect(await urls()).toEqual(before);

  // Its window closes with it.
  await closeTab("Delta");
  await expect
    .poll(() => app.texts(TAB_LINKS))
    .toEqual(["Alpha", "Beta", "Gamma"]);
  expect(await app.windows()).toHaveLength(1);
  await app.click(undoButton);
  await expect.poll(() => app.texts(TAB_LINKS)).toEqual(all);
  await expect.poll(urls).toEqual(before);
});

test("Undo reports a closed tab Firefox refuses to reopen", async ({ app }) => {
  await app.openPages("Alpha", "Beta");
  // Extensions may not open privileged about: pages.
  await app.driver.get("about:support");
  const view = await app.openExtension(FULL_VIEW);
  await app.waitForCurrentSession(2);

  const failToReopen = async () => {
    const row = '//li[a[starts-with(@href, "about:support")]]';

    await app.hover(By.xpath(row));
    await app.click(By.xpath(`${row}//button[@aria-label="Close tab"]`));
    await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha"]);
    await app.click(undoButton);
    await expect
      .poll(async () => (await app.texts('[role="alert"]')).join())
      .toContain("Undo failed");
    await expect.poll(() => app.texts(TAB_LINKS)).toEqual(["Alpha"]);
  };

  await failToReopen();

  // No blank window stays behind when the tab's own window is gone.
  await app.driver.switchTo().newWindow("window");
  await app.driver.get("about:support");
  await app.driver.switchTo().window(view);
  await app.waitForCurrentSession(2);
  await failToReopen();
  await expect.poll(async () => (await app.windows()).length).toBe(1);
});

test("the toolbar popup shows the saved sessions", async ({ app }) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");

  const popup = await app.openToolbarPopup();

  await expect
    .poll(() =>
      popup<string[]>(
        `[...content.document.querySelectorAll("li h2")].map((el) => el.textContent.trim())`,
      ),
    )
    .toEqual(["Work"]);
  // The popup, not the full view: only the popup offers to open the full view.
  expect(
    await popup<boolean>(
      `Boolean(content.document.querySelector('[aria-label="Open full view"]'))`,
    ),
  ).toBe(true);
});

test("a tag created on a session shows its colour in the pane", async ({
  app,
}) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");

  await app.rowAction("Work", "Add tag");

  const input = await app.find(dialogInput);

  // Nothing typed: the dialog stays open and stores nothing.
  await input.sendKeys(Key.ENTER);
  expect(await app.getSetting("tags")).toBeNull();

  await input.sendKeys("Client");
  await app.click(dialogButton("Save"));
  await expect.poll(() => app.texts("p .tag-color")).toEqual(["Client"]);

  const created = await app.getSetting("tags");

  expect(created).toEqual({ Client: expect.any(Number) });
  expect(
    await app.run(
      'return getComputedStyle(document.querySelector("p .tag-color")).backgroundColor',
    ),
  ).not.toBe("rgba(0, 0, 0, 0)");

  // Typing the name of an existing tag uses that tag instead of recolouring it.
  // The virtual mouse never left the row: without a move away it sends no hover.
  await app.hover(currentSessionCard);
  await app.rowAction("Work", "Change tag");
  await app.click(By.css('dialog[open] option[value="createANewTag"]'));
  await (await app.find(dialogInput)).sendKeys("Client");
  await app.click(dialogButton("Save"));
  await expect.poll(() => app.texts("dialog[open]")).toEqual([]);
  expect(await app.getSetting("tags")).toEqual(created);
});

test("a session whose tag has no saved colour shows the accent", async ({
  app,
}) => {
  await app.openPages("Alpha");
  await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");

  await app.rowAction("Work", "Add tag");
  // Also the name of a property every object inherits.
  await (await app.find(dialogInput)).sendKeys("constructor");
  await app.click(dialogButton("Save"));
  await expect
    .poll(async () => (await app.texts("li .facts")).join())
    .toContain("constructor");

  // As after importing a backup: its tags are not added to the settings.
  await app.setSettings({ tags: {} });
  await app.driver.navigate().refresh();
  await app.find(sessionRow("Work"));

  const [band, accent] = await app.run<string[]>(
    `const probe = document.body.appendChild(document.createElement("i"));
     probe.style.color = "hsl(var(--accent))";
     return [
       getComputedStyle(document.querySelector("li:has(h2) span")).backgroundColor,
       getComputedStyle(probe).color,
     ];`,
  );

  expect(band).toBe(accent);
});
