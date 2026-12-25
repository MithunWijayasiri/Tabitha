import { readFile } from "node:fs/promises";
import { changeSettings, expect, OPTIONS, sessionRows, test } from "./fixtures";

for (const { exportCompressed, extension, start } of [
  { exportCompressed: true, extension: ".tab", start: "TBTH1" },
  { exportCompressed: false, extension: ".tab.json", start: '{"tabitha":1,' },
]) {
  test(`restores a deleted session from a ${extension} backup`, async ({
    view,
    openTabs,
    openView,
  }, testInfo) => {
    await openTabs("Alpha", "Beta");
    await openView();
    await changeSettings(view, { exportCompressed });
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
      new RegExp(`${extension.replaceAll(".", "\\.")}$`),
    );

    const file = testInfo.outputPath(`backup${extension}`);

    await download.saveAs(file);

    expect((await readFile(file, "utf8")).startsWith(start)).toBe(true);

    await openView();
    await rows.hover();
    await rows.getByRole("button", { name: "Delete session" }).click();
    await view
      .getByRole("dialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(rows).toHaveCount(0);

    await openView(`${OPTIONS}#backup`);

    const input = view.getByLabel("Import sessions");

    await input.setInputFiles(file);
    await expect(
      view.getByRole("status").filter({ hasText: "Imported 1, skipped 0" }),
    ).toBeVisible();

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
}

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

  for (const [name, content, message] of [
    ["notes.txt", "notes", "Choose a .tab or .tab.json file"],
    ["corrupt.tab", "TBTH1 not compressed data", "empty or corrupt"],
    ["garbage.tab.json", "{ not json", "empty or corrupt"],
    [
      "other-version.tab.json",
      '{"tabitha":2,"sessions":[{"id":"a","title":"b","windows":[]}]}',
      "empty or corrupt",
    ],
    [
      "no-windows.tab.json",
      '{"tabitha":1,"sessions":[{"id":"a","title":"b"}]}',
      "empty or corrupt",
    ],
  ] as const) {
    await view.getByLabel("Import sessions").setInputFiles({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(content),
    });

    await expect(alert, name).toContainText(message);

    // Cleared, so the next file cannot pass on this one's message.
    await view.getByRole("button", { name: "Dismiss" }).click();
    await expect(alert).toHaveCount(0);
  }

  await openView();

  await expect(sessionRows(view)).toHaveCount(1);
});
