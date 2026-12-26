import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import lz from "lz-string";
import { By } from "selenium-webdriver";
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
  const headings = () => app.texts("main h2");
  const hash = () => app.run<string>("return location.hash");

  await app.openExtension(OPTIONS);
  await expect.poll(headings).toContain("Restoring sessions");

  for (const [link, route, heading] of [
    ["Appearance", "#appearance", "Appearance"],
    ["Backup", "#backup", "Backup"],
    ["Shortcuts", "#keyboard-shortcuts", "Keyboard shortcuts"],
    ["About", "#about", "About"],
  ]) {
    await app.click(By.linkText(link!.toUpperCase()));
    await expect.poll(hash).toBe(route);
    await expect.poll(async () => (await headings())[0]).toBe(heading);
  }

  await app.driver.navigate().back();
  await expect
    .poll(async () => (await headings())[0])
    .toBe("Keyboard shortcuts");

  await app.driver.navigate().refresh();
  await expect
    .poll(async () => (await headings())[0])
    .toBe("Keyboard shortcuts");

  // Tags moved into Appearance.
  await app.openExtension(`${OPTIONS}#tags`);
  await expect.poll(hash).toBe("#appearance");
  await expect.poll(headings).toEqual(["Appearance", "Tags"]);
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
  await app.openExtension(OPTIONS);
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
  const options = await app.openExtension(OPTIONS);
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
  const options = await app.openExtension(OPTIONS);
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
