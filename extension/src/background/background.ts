import browser from "webextension-polyfill";
import {
  createTab,
  openInNewWindow,
  openSession,
  reopenTab,
  restoreSessionIntoWindow,
} from "./utils/browser";
import { sessionStore } from "@/core/utils/database";
import {
  getStorage,
  getStorageItem,
  setStorage,
  STORAGE_PREFIX,
} from "@/core/utils/storage";
import { log } from "@/core/utils/log";
import { formatTimestamp } from "@/core/utils/formatTimestamp";
import { saveSession } from "@/core/utils/saveSession";
import { createSerializer } from "@/core/utils/serialize";
import { tagHue } from "@/core/utils/tagHue";
import { autoSaveDefaults } from "@/core/constants/shared";
import type { Settings } from "@/core/types";
import { sendMessage, type Message } from "@/core/utils/messages";

async function createTimer() {
  const [settings, alarm] = await Promise.all([
    getStorage(autoSaveDefaults as Settings),
    browser.alarms.get("tabitha-autosave"),
  ]);

  // The alarm lives outside storage: "Reset all settings" turns autosave off but leaves it.
  if (!settings.autoSave) {
    await browser.alarms.clear("tabitha-autosave");

    return;
  }

  if (
    typeof alarm === "undefined" ||
    alarm.periodInMinutes !== settings.autoSaveTimer
  )
    browser.alarms.create("tabitha-autosave", {
      periodInMinutes: settings.autoSaveTimer,
    });
}

// Autosave and context-menu saves both read a save guard, then write it back;
// overlapping timer updates could clear an alarm the later one relies on.
const serialize = createSerializer();

serialize(createTimer);

browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== "tabitha-autosave") return;

  serialize(async () => {
    if (!(await getStorageItem("autoSave", autoSaveDefaults.autoSave))) return;

    let saved;

    try {
      saved = await saveSession({
        source: "autosave",
        title: "Autosave",
        tag: "Autosave",
      });
    } catch (error) {
      log.error("autosave failed:", error);

      return;
    }

    // Prune only behind a new autosave: older ones go once a newer copy exists.
    if (saved.status !== "saved") return;

    const { autoSaveReplace, autoSaveMaxSessions } = await getStorage(
      autoSaveDefaults as Settings,
    );

    const pruned = await sessionStore.pruneAutosaves(
      autoSaveReplace ? 1 : autoSaveMaxSessions,
      saved.session.id,
    );

    // Only a prune is left to announce: saveSession broadcasts its own save, and
    // a broadcast without a change would drop a pending undo in open views.
    if (!pruned.length) return;

    sendMessage({ message: "sessionsDeleted", ids: pruned });
  });
});

// Up to v0.2.1 a tag held hand-picked background and text colours instead of a hue.
async function migrateTags() {
  const stored: Record<string, unknown> = await getStorageItem("tags", {});
  // No prototype: assigning "__proto__", a valid tag, would otherwise be lost.
  const tags: Settings["tags"] = Object.create(null);

  for (const [name, value] of Object.entries(stored))
    tags[name] = typeof value === "number" ? value : tagHue(tags, name);

  await setStorage({ tags });
}

browser.runtime.onInstalled.addListener((details) => {
  if (details.reason === "update") {
    setStorage({ updated: true });
    migrateTags();
    // Compressed .tab exports ended with v0.2.1.
    browser.storage.local.remove(`${STORAGE_PREFIX}exportCompressed`);
  }

  const contexts: browser.Menus.ContextType[] = ["page", "action"];

  browser.contextMenus.create({
    id: "tabitha-save",
    title: "Save session",
    contexts,
  });
  browser.contextMenus.create({
    id: "tabitha-save-window",
    title: "Save window",
    contexts,
  });
});

browser.contextMenus.onClicked.addListener(({ menuItemId }, tab) => {
  serialize(async () => {
    const title = formatTimestamp(Date.now());

    switch (menuItemId) {
      case "tabitha-save":
        try {
          await saveSession({ source: "context-menu", title });
        } catch (error) {
          log.error("context save failed:", error);
        }
        break;
      case "tabitha-save-window":
        {
          /*
           * Taken from the clicked tab where possible: window focus can move while the
           * storage read settles, and getCurrent() would then resolve the wrong window.
           */
          const window =
            tab?.windowId === undefined
              ? await browser.windows.getCurrent({ populate: false })
              : await browser.windows.get(tab.windowId);

          try {
            await saveSession({ source: "save-window", title, window });
          } catch (error) {
            log.error("context save failed:", error);
          }
        }
        break;
    }
  });
});

browser.runtime.onMessage.addListener((request: unknown) => {
  const message = request as Message;

  switch (message.message) {
    case "openWindow": {
      openInNewWindow(message.window, message.discarded);
      break;
    }

    case "openTab": {
      createTab(message.tab, undefined, message.discarded);
      break;
    }

    case "reopenTab": {
      return reopenTab(message.window, message.index);
    }

    case "restoreSession": {
      openSession(message.session, message.discarded);
      break;
    }

    case "restoreIntoWindow": {
      return restoreSessionIntoWindow(
        message.session,
        message.windowId,
        message.discarded,
      );
    }

    case "scheduleAutoSave": {
      serialize(createTimer);
      break;
    }
  }
});
