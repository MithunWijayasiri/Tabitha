import { readFile } from "node:fs/promises";
import type browser from "webextension-polyfill";
import { changeSettings, expect, OPTIONS, sessionRows, test } from "./fixtures";

declare const chrome: typeof browser;

test("restores a deleted session and its tag colours from a backup", async ({
  view,
  openTabs,
  openView,
}, testInfo) => {
  await openTabs("Alpha", "Beta");
  await openView();
  await changeSettings(view, { tags: { Work: 28, Home: 150 } });
  await expect(view.getByRole("link")).toHaveText(["Alpha", "Beta"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();

  const rows = sessionRows(view);

  await expect(rows).toHaveCount(1);

  const title = await rows.getByRole("heading").innerText();

  await openView(`${OPTIONS}#backup`);

  const downloading = view.waitForEvent("download");

  await view.getByRole("button", { name: "Export sessions" }).click();

  const download = await downloading;

  expect(download.suggestedFilename()).toMatch(
    /^tabitha-backup-\d{4}-\d\d-\d\d\.json$/,
  );

  const file = testInfo.outputPath("backup.json");

  await download.saveAs(file);

  expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({
    tabitha: 2,
    sessions: [{ title }],
    tags: { Work: 28, Home: 150 },
  });

  await openView();
  await rows.hover();
  await rows.getByRole("button", { name: "Delete session" }).click();
  await view
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(rows).toHaveCount(0);

  await openView(`${OPTIONS}#backup`);
  await changeSettings(view, { tags: { Work: 5 } });

  const input = view.getByLabel("Import sessions");

  await input.setInputFiles(file);
  await expect(
    view.getByRole("status").filter({ hasText: "Imported 1, skipped 0" }),
  ).toBeVisible();

  // A missing tag comes back; a colour chosen since the export stays.
  await expect
    .poll(() => view.evaluate(() => chrome.storage.local.get("tabitha.tags")))
    .toEqual({ "tabitha.tags": { Work: 5, Home: 150 } });

  // A session that is already stored is not imported twice.
  await input.setInputFiles(file);
  await expect(
    view.getByRole("status").filter({ hasText: "Imported 0, skipped 1" }),
  ).toBeVisible();

  await openView();

  await expect(rows.getByRole("heading")).toHaveText(title);
  await rows.getByRole("button", { name: /1 window · 2 tabs/ }).click();
  await expect(view.getByText(/^Saved /)).toBeVisible();
  await expect(view.getByRole("link")).toHaveText(["Alpha", "Beta"]);
});

test("refuses to export when nothing is saved", async ({ view, openView }) => {
  const downloads: string[] = [];

  view.on("download", (download) =>
    downloads.push(download.suggestedFilename()),
  );

  await openView(`${OPTIONS}#backup`);
  await view.getByRole("button", { name: "Export sessions" }).click();

  await expect(view.getByRole("alert")).toContainText("Nothing to export");
  expect(downloads).toEqual([]);
});

test("rejects files that are not backups and adds nothing", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sessionRows(view)).toHaveCount(1);

  await openView(`${OPTIONS}#backup`);

  const alert = view.getByRole("alert");

  // Valid until something is replaced.
  const backup = (file: object, session: object = {}) =>
    JSON.stringify({
      tabitha: 2,
      tags: {},
      sessions: [
        {
          id: "a",
          title: "b",
          dateSaved: 1,
          windows: [{ tabs: [{ url: "https://example.com" }] }],
          ...session,
        },
      ],
      ...file,
    });

  for (const [name, content] of [
    ["notes.txt", "notes"],
    ["garbage.json", "{ not json"],
    ["newer-version.json", backup({ tabitha: 3 })],
    ["bad-tags.json", backup({ tags: { Work: "red" } })],
    ["no-windows.json", backup({}, { windows: undefined })],
    ["no-date.json", backup({}, { dateSaved: undefined })],
    ["bad-tab.json", backup({}, { windows: [{ tabs: [null] }] })],
  ] as const) {
    await view.getByLabel("Import sessions").setInputFiles({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(content),
    });

    await expect(alert, name).toContainText("not a Tabitha backup");

    // Cleared, so the next file cannot pass on this one's message.
    await view.getByRole("button", { name: "Dismiss" }).click();
    await expect(alert).toHaveCount(0);
  }

  await openView();

  await expect(sessionRows(view)).toHaveCount(1);
});
