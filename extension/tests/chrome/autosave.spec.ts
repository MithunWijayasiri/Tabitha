import type { Page } from "@playwright/test";
import type browser from "webextension-polyfill";
import { changeSettings, expect, OPTIONS, sessionRows, test } from "./fixtures";

declare const chrome: typeof browser;

const alarmPeriod = (page: Page) =>
  page.evaluate(
    async () =>
      (await chrome.alarms.get("tabitha-autosave"))?.periodInMinutes ?? null,
  );

/*
 * Fires the autosave alarm now: unpacked extensions have no minimum delay. The
 * period stays, so the background keeps it as its own alarm. Resolves once it fired.
 */
const fireAlarm = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const fired = () => {
          chrome.alarms.onAlarm.removeListener(fired);
          resolve();
        };

        chrome.alarms.onAlarm.addListener(fired);
        chrome.alarms.create("tabitha-autosave", {
          when: Date.now(),
          periodInMinutes: 15,
        });
      }),
  );

/*
 * The background queues this behind a running autosave, so seeing its effect on
 * the alarm means the autosave has finished.
 */
const reschedule = (page: Page) =>
  page.evaluate(() =>
    chrome.runtime.sendMessage({ message: "scheduleAutoSave" }),
  );

test("autosaves when the alarm fires", async ({ view, openTabs, openView }) => {
  await openTabs("Alpha", "Beta");
  await openView(`${OPTIONS}#saving`);

  // The description sits in the switch's label: the title alone also names the section.
  const toggle = view.getByText("Saves all open windows in the background.");

  await toggle.click();
  await expect(view.getByRole("switch", { name: "Autosave" })).toBeChecked();
  await expect.poll(() => alarmPeriod(view)).toBe(15);

  await openView();
  await expect(view.getByRole("link")).toHaveText(["Alpha", "Beta"]);

  await fireAlarm(view);

  const rows = sessionRows(view);

  await expect(rows.getByRole("heading")).toHaveText("Autosave");
  await expect(rows).toContainText("1 window · 2 tabs");
  // A background snapshot does not count as the user's save.
  await expect(
    view.getByRole("button", { name: "Save", exact: true }),
  ).toBeEnabled();

  await openView(`${OPTIONS}#saving`);
  await toggle.click();

  await expect.poll(() => alarmPeriod(view)).toBeNull();
});

test("saves nothing when the alarm fires with autosave off", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);

  await fireAlarm(view);
  await reschedule(view);
  // With autosave off, rescheduling removes the alarm.
  await expect.poll(() => alarmPeriod(view)).toBeNull();

  await view.reload();
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);
  await view.getByRole("button", { name: "Save", exact: true }).click();

  await expect(view.getByRole("status")).toContainText("Session saved");
  await expect(sessionRows(view)).toHaveCount(1);
  await expect(sessionRows(view).getByRole("heading")).not.toHaveText(
    "Autosave",
  );
});

test("does not autosave the same tabs twice", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  // Keeping several, so a duplicate would not be pruned away.
  await changeSettings(view, { autoSave: true, autoSaveReplace: false });
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);

  const rows = sessionRows(view);

  await fireAlarm(view);
  await expect(rows).toHaveCount(1);

  await fireAlarm(view);
  await view.evaluate(() =>
    chrome.storage.local.set({ "tabitha.autoSaveTimer": 16 }),
  );
  await reschedule(view);
  await expect.poll(() => alarmPeriod(view)).toBe(16);

  await view.reload();
  await expect(rows).toHaveCount(1);

  // Once a tab changes, the same alarm saves again.
  await openTabs("Beta");
  await view.bringToFront();
  await expect(view.getByRole("link")).toHaveText(["Alpha", "Beta"]);
  await fireAlarm(view);

  await expect(rows).toHaveCount(2);
});

// Row text keeps the markup's line breaks, hence \s and [\s\S] in these patterns.
const ONE_TAB = /1\s+tab\b/;
const TWO_TABS = /2\s+tabs/;
const THREE_TABS = /3\s+tabs/;
const AUTOSAVE_ONE_TAB = /Autosave[\s\S]*1\s+tab\b/;
const AUTOSAVE_TWO_TABS = /Autosave[\s\S]*2\s+tabs/;
const MANUAL_ONE_TAB = /^(?![\s\S]*Autosave)[\s\S]*1\s+tab\b/;

test("replaces the last autosave and keeps the manual save", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await changeSettings(view, { autoSave: true, autoSaveReplace: true });
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);

  const rows = sessionRows(view);

  await view.getByRole("button", { name: "Save", exact: true }).click();
  await expect(rows).toHaveText([MANUAL_ONE_TAB]);
  await fireAlarm(view);
  await expect(rows).toHaveText([AUTOSAVE_ONE_TAB, MANUAL_ONE_TAB]);

  await openTabs("Beta");
  await view.bringToFront();
  await fireAlarm(view);

  await expect(rows).toHaveText([AUTOSAVE_TWO_TABS, MANUAL_ONE_TAB]);
  await view.reload();
  await expect(rows).toHaveText([AUTOSAVE_TWO_TABS, MANUAL_ONE_TAB]);
});

test("deletes the oldest autosave at the keep limit", async ({
  view,
  openTabs,
  openView,
}) => {
  await openTabs("Alpha");
  await openView();
  await changeSettings(view, {
    autoSave: true,
    autoSaveReplace: false,
    autoSaveMaxSessions: 2,
  });
  await expect(view.getByRole("link")).toHaveText(["Alpha"]);

  const rows = sessionRows(view);

  await fireAlarm(view);
  await expect(rows).toHaveText([ONE_TAB]);

  await openTabs("Beta");
  await view.bringToFront();
  await fireAlarm(view);
  await expect(rows).toHaveText([TWO_TABS, ONE_TAB]);

  await openTabs("Gamma");
  await view.bringToFront();
  await fireAlarm(view);

  await expect(rows).toHaveText([THREE_TABS, TWO_TABS]);
  await view.reload();
  await expect(rows).toHaveText([THREE_TABS, TWO_TABS]);
});
