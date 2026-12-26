import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import lz from "lz-string";
import { By, Key } from "selenium-webdriver";
import {
  dialogButton,
  expect,
  exportButton,
  fileInput,
  FULL_VIEW,
  OPTIONS,
  switchLabel,
  test,
  type App,
} from "./fixtures";

const isOn = (app: App, name: string) =>
  app.run<boolean>(
    'return document.querySelector(`input[aria-label="${arguments[0]}"]`)?.checked',
    name,
  );

test("a setting persists across a reload", async ({ app }) => {
  await app.openExtension(OPTIONS);
  await expect.poll(() => isOn(app, "Restore tabs unloaded")).toBe(true);

  await app.click(switchLabel("Restore tabs unloaded"));
  await expect.poll(() => app.getSetting("discarded")).toBe(false);

  await app.driver.navigate().refresh();
  await expect.poll(() => isOn(app, "Restore tabs unloaded")).toBe(false);
});

test("the hash picks the options page", async ({ app }) => {
  const headings = () => app.texts("main h2:not(dialog h2)");
  const hash = () => app.run<string>("return location.hash");

  await app.openExtension(OPTIONS);
  await expect.poll(headings).toEqual(["General"]);

  for (const [link, route] of [
    ["Saving", "#saving"],
    ["Appearance", "#appearance"],
    ["Tags", "#tags"],
    ["Backup & reset", "#backup"],
    ["Shortcuts", "#keyboard-shortcuts"],
    ["About", "#about"],
  ]) {
    await app.click(By.linkText(link!));
    await expect.poll(hash).toBe(route);
    await expect.poll(headings).toEqual([link]);
  }

  await app.driver.navigate().back();
  await expect.poll(headings).toEqual(["Shortcuts"]);

  await app.driver.navigate().refresh();
  await expect.poll(headings).toEqual(["Shortcuts"]);

  // Back past the first link: the address has no hash again.
  for (let step = 0; step < 5; step++) await app.driver.navigate().back();
  await expect.poll(hash).toBe("");
  await expect.poll(headings).toEqual(["General"]);
});

for (const { extension, compressed } of [
  { extension: ".tab", compressed: true },
  { extension: ".tab.json", compressed: false },
]) {
  test(`a ${extension} export imports the deleted session again`, async ({
    app,
  }) => {
    await app.openPages("Alpha");
    const view = await app.openExtension(FULL_VIEW);
    await app.saveSession("Work");

    const options = await app.openExtension(`${OPTIONS}#backup`);

    if (!compressed) await app.click(switchLabel("Compress the export file"));
    await expect
      .poll(() => isOn(app, "Compress the export file"))
      .toBe(compressed);

    await app.click(exportButton);

    // A `.part` file sits beside the empty target until the download is complete.
    const downloads = () =>
      existsSync(app.downloadDir) ? readdirSync(app.downloadDir) : [];

    await expect
      .poll(() => {
        const [name, ...others] = downloads();

        return (
          !!name &&
          !others.length &&
          statSync(path.join(app.downloadDir, name)).size > 0
        );
      })
      .toBe(true);

    const [name] = downloads();
    const file = path.join(app.downloadDir, name!);
    const content = readFileSync(file, "utf8");

    expect(name!.endsWith(extension)).toBe(true);
    if (compressed) expect(content.startsWith("TBTH1")).toBe(true);
    else
      expect(JSON.parse(content)).toMatchObject({
        tabitha: 1,
        sessions: [{ title: "Work" }],
      });

    await app.driver.switchTo().window(view);
    await app.rowAction("Work", "Delete session");
    await app.click(dialogButton("Delete"));
    await expect.poll(() => app.sessionTitles()).toEqual([]);

    await app.driver.switchTo().window(options);
    await app.driver.findElement(fileInput).sendKeys(file);
    await expect
      .poll(async () => (await app.texts('[role="status"]')).join())
      .toContain("Imported 1, skipped 0");

    await app.driver.switchTo().window(view);
    await expect.poll(() => app.sessionTitles()).toEqual(["Work"]);
    await app.click(By.xpath('//li//button[h2[.="Work"]]'));
    await expect
      .poll(() => app.texts('li a[target="_blank"]'))
      .toEqual(["Alpha"]);
  });
}

test("shows favicons from old and new backups", async ({ app }, testInfo) => {
  const icon = (color: string) =>
    `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><rect width='16' height='16' fill='${color}'/></svg>`;

  const tab = (id: number, name: string, favIconUrl: string) => ({
    id,
    title: name,
    url: app.server.url(name),
    favIconUrl,
    active: false,
  });

  const file = testInfo.outputPath("icons.tab.json");

  writeFileSync(
    file,
    JSON.stringify({
      tabitha: 1,
      sessions: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          title: "Icons",
          dateSaved: 1,
          windowsNumber: 1,
          tabsNumber: 2,
          windows: [
            {
              id: 1,
              tabs: [
                // Compressed is how v0.2.0 and earlier stored icons.
                tab(1, "Old", lz.compress(icon("red"))),
                tab(2, "New", icon("blue")),
              ],
            },
          ],
        },
      ],
    }),
  );

  await app.openExtension(`${OPTIONS}#backup`);
  await app.driver.findElement(fileInput).sendKeys(file);
  await expect
    .poll(async () => (await app.texts('[role="status"]')).join())
    .toContain("Imported 1, skipped 0");

  await app.openExtension(FULL_VIEW);
  await app.click(By.xpath('//li//button[h2[.="Icons"]]'));
  await expect
    .poll(() => app.texts('li a[target="_blank"]'))
    .toEqual(["Old", "New"]);
  expect(
    await app.run(
      'return [...document.querySelectorAll("li img")].map((img) => img.getAttribute("src"))',
    ),
  ).toEqual([icon("red"), icon("blue")]);
});

test("the autosave alarm saves an Autosave session", async ({ app }) => {
  await app.openPages("Alpha");
  const view = await app.openExtension(FULL_VIEW);
  await app.openExtension(`${OPTIONS}#saving`);
  await app.enableAutosave();

  await app.fireAutosave();

  await app.driver.switchTo().window(view);
  await expect.poll(() => app.sessionTitles()).toEqual(["Autosave"]);
  await expect
    .poll(() => app.texts("li .facts"))
    .toEqual([expect.stringMatching(/^1 window ?· ?1 tab\b.*Autosave$/)]);
});

/* Each save is awaited in the list before the tabs change again, so no alarm reads the next
   set. Tab counts tell the autosaves apart. */
test("Replace last keeps one autosave and leaves other sessions", async ({
  app,
}) => {
  await app.openPages("Alpha");
  const page = await app.driver.getWindowHandle();
  const view = await app.openExtension(FULL_VIEW);
  await app.saveSession("Work");
  const options = await app.openExtension(`${OPTIONS}#saving`);
  await app.enableAutosave();

  await app.fireAutosave();
  await app.driver.switchTo().window(view);
  await expect.poll(() => app.sessionTitles()).toEqual(["Autosave", "Work"]);

  await app.addTab(page, "Beta");
  await app.driver.switchTo().window(options);
  await app.fireAutosave();

  await app.driver.switchTo().window(view);
  await expect
    .poll(() => app.texts("li .facts"))
    .toEqual([
      expect.stringMatching(/\b2 tabs\b.*Autosave$/),
      expect.stringMatching(/\b1 tab\b/),
    ]);
  expect(await app.sessionTitles()).toEqual(["Autosave", "Work"]);
});

test("Keep several drops the oldest autosave at the limit", async ({ app }) => {
  await app.openPages("Alpha");
  const page = await app.driver.getWindowHandle();
  const view = await app.openExtension(FULL_VIEW);
  const options = await app.openExtension(`${OPTIONS}#saving`);
  await app.setSettings({ autoSaveReplace: false, autoSaveMaxSessions: 2 });
  await app.enableAutosave();

  const tabs = (count: number) =>
    expect.stringMatching(new RegExp(`\\b${count} tabs?\\b`));
  const autosave = async (listed: number[]) => {
    await app.driver.switchTo().window(options);
    await app.fireAutosave();
    await app.driver.switchTo().window(view);
    await expect.poll(() => app.texts("li .facts")).toEqual(listed.map(tabs));
  };

  await autosave([1]);
  await app.addTab(page, "Beta");
  await autosave([2, 1]);
  await app.addTab(page, "Gamma");
  await autosave([3, 2]);
});

test("each new tag gets its own colour, adjusted to the theme", async ({
  app,
}) => {
  await app.openExtension(`${OPTIONS}#tags`);

  const name = await app.find(By.css('input[aria-label="New tag name"]'));
  const count = (css: string) =>
    app.run<number>(
      "return document.querySelectorAll(arguments[0]).length",
      css,
    );
  const colors = () =>
    app.run<string[]>(
      `return [...document.querySelectorAll("main .tag-color")].map((tag) => {
         const { backgroundColor, color } = getComputedStyle(tag);
         return color + " on " + backgroundColor;
       })`,
    );

  // Nothing typed: nothing added.
  await name.sendKeys(Key.ENTER);
  expect(await app.getSetting("tags")).toBeNull();

  // Enter goes in a separate call: in one batch it lands before the button is enabled.
  for (const tag of ["Work", "Home"]) {
    await name.sendKeys(tag);
    await name.sendKeys(Key.ENTER);
    await expect.poll(() => name.getAttribute("value")).toBe("");
  }

  expect(await count('main input[type="color"]')).toBe(0);

  const before = await colors();

  expect(new Set(before).size).toBe(2);

  await app.click(By.css("header button"));
  await expect
    .poll(async () =>
      (await colors()).filter((color) => before.includes(color)),
    )
    .toEqual([]);
  expect(new Set(await colors()).size).toBe(2);

  // A name already in use is refused and keeps its colour.
  const tags = await app.getSetting("tags");

  await name.sendKeys("Work");
  await name.sendKeys(Key.ENTER);
  await expect
    .poll(async () => (await app.texts('[role="alert"]')).join())
    .toContain("already exists");
  expect(await app.getSetting("tags")).toEqual(tags);
});

test("accent swatches all differ, and Default undoes a pick", async ({
  app,
}) => {
  await app.openExtension(`${OPTIONS}#appearance`);

  const swatch = (name: string) =>
    By.css(`button[aria-label="Use ${name} accent colour"]`);
  const accent = () =>
    app.run<string>(
      'return getComputedStyle(document.documentElement).getPropertyValue("--accent")',
    );

  await app.find(swatch("default"));

  const initial = await accent();
  const colors = await app.run<string[]>(
    `return [...document.querySelectorAll('button[aria-label$="accent colour"]')]
       .map((button) => getComputedStyle(button).backgroundColor)`,
  );

  expect(colors.length).toBeGreaterThan(1);
  expect(new Set(colors).size).toBe(colors.length);

  await app.click(swatch("purple"));
  await expect.poll(accent).not.toBe(initial);

  await app.click(swatch("default"));
  await expect.poll(accent).toBe(initial);
});

test("a # code sets a custom accent, anything else is refused", async ({
  app,
}) => {
  await app.openExtension(`${OPTIONS}#appearance`);

  const code = await app.find(By.css('input[aria-label="Custom colour code"]'));
  const value = () => code.getAttribute("value");
  // Typed over the selection: clear() would commit an empty value first. Separate
  // calls: in one, Control stays down and the text is not typed.
  const enter = async (text: string) => {
    await code.sendKeys(Key.chord(Key.CONTROL, "a"));
    await code.sendKeys(text, Key.ENTER);
  };

  await enter("#12zz9f");
  await expect
    .poll(async () => (await app.texts('[role="alert"]')).join())
    .toContain("Enter a colour code");
  expect(await value()).toBe("");
  expect(await app.getSetting("accentColor")).toBeNull();

  // The # is optional.
  await enter("12AB9F");
  await expect.poll(value).toBe("#12ab9f");
  await expect.poll(() => app.getSetting("accentColor")).toBe("#12ab9f");

  // Too long is refused as well, not cut to a code that fits.
  for (const refused of ["#fff", "#3c79be80"]) {
    await enter(refused);
    await expect.poll(value).toBe("#12ab9f");
    expect(await app.getSetting("accentColor")).toBe("#12ab9f");
  }

  await enter(Key.BACK_SPACE);
  await expect.poll(() => app.getSetting("accentColor")).toBe("");
});
