import type { UUID } from "crypto";
import type {
  Session,
  SessionSummary,
  BrowserTab,
  FilterOptions,
} from "@/core/types";
import { derived, get, writable, type Writable } from "svelte/store";
import { sessionStore, toSummary } from "@utils/database";
import { removeTab } from "@utils/removeTab";
import { settings, notification, filterOptions } from "@/core/state";
import {
  generateSession,
  sendMessage,
  filterTagsAndSort,
  sessionSignature,
  getSession,
  isExtensionViewed,
  log,
  saveSession,
  createSerializer,
  type Message,
} from "@/core/utils";
import { createCurrentSessionReader } from "./currentSession";
import { createDeletedSessionUndo, type DeletedSession } from "./undoDelete";
import browser from "webextension-polyfill";

export const currentSession: Writable<Session> = writable();

export const sessions = (() => {
  const { subscribe, set, update }: Writable<SessionSummary[]> = writable([]);

  const selection: Writable<Session> = writable();

  const loaded = writable(false);

  const serialize = createSerializer();

  const lastDeleted = createDeletedSessionUndo();

  const pending = writable(0);

  // True from the moment a mutation is queued until the queue drains.
  const busy = derived(pending, (count) => count > 0);

  function queued<T>(action: () => Promise<T>) {
    pending.update((count) => count + 1);

    return serialize(action).finally(() =>
      pending.update((count) => count - 1),
    );
  }

  /*
   * The current session is read in every context that loads this store, popup row
   * or not: the palette offers "save current session" everywhere, and a value
   * snapshotted at load time would save the wrong tabs. No component owns it.
   */
  const current = createCurrentSessionReader({
    store: currentSession,

    read: async () => {
      await settings.init(); // the filters come from storage - never from the defaults

      const { excludePinned, urlFilterList, currentWindowOnly } = get(settings);

      return getSession(
        {
          pinned: excludePinned ? false : undefined,
          url: urlFilterList,
        },
        currentWindowOnly,
      );
    },

    watch: (events) => {
      let scope = get(settings).currentWindowOnly;

      const unsubscribe = settings.subscribe(({ currentWindowOnly }) => {
        if (currentWindowOnly === scope) return;

        scope = currentWindowOnly;

        events.changed();
      });

      const trackedTabFields = [
        "url",
        "title",
        "favIconUrl",
        "pinned",
        "discarded",
        "mutedInfo",
        "groupId",
        "isInReaderMode",
      ];

      const onFocusChanged = (windowId: number) => {
        if (windowId !== browser.windows.WINDOW_ID_NONE) events.changed();
      };

      const onUpdated = (_tabId: number, changeInfo: object) => {
        if (trackedTabFields.some((field) => field in changeInfo))
          events.changed();
      };

      browser.windows.onFocusChanged.addListener(onFocusChanged);
      browser.tabs.onCreated.addListener(events.changed);
      browser.tabs.onUpdated.addListener(onUpdated);
      browser.tabs.onActivated.addListener(events.changed);
      browser.tabs.onMoved.addListener(events.changed);
      browser.tabs.onDetached.addListener(events.changed);
      browser.tabs.onRemoved.addListener(events.removed);

      return () => {
        unsubscribe();
        browser.windows.onFocusChanged.removeListener(onFocusChanged);
        browser.tabs.onCreated.removeListener(events.changed);
        browser.tabs.onUpdated.removeListener(onUpdated);
        browser.tabs.onActivated.removeListener(events.changed);
        browser.tabs.onMoved.removeListener(events.changed);
        browser.tabs.onDetached.removeListener(events.changed);
        browser.tabs.onRemoved.removeListener(events.removed);
      };
    },

    visible: isExtensionViewed,

    onVisibilityChange: (handler) =>
      document.addEventListener("visibilitychange", handler),

    // The view's own selection: a local fallback leaves the shared setting alone.
    selectedId: () => get(selection)?.id ?? get(settings).selectionId,

    select: (session) => selection.set(session),

    // The live session, never the selection: a saved session may be selected
    // when a window closes, and deleteTab would persist the removal into it.
    removeTab: (windowIndex, tab) => {
      const live = get(currentSession);

      if (!live) return;

      removeTab(live, windowIndex, tab);

      currentSession.set(live);

      if (get(selection)?.id === "current") selection.set(live);
    },
  });

  load();

  async function load() {
    try {
      await settings.init(); // to fix inconsistent behaviour with FF and Chrome - need to check

      // Every view opens on the current session; selectionId only keeps open views in step.
      // Reset before the list renders, so a click made while it loads still wins.
      if (get(settings).selectionId !== "current") {
        settings.changeSetting("selectionId", "current");
      }

      await sessionStore.iterateSessions("dateSaved", set, 50);

      await current.ready; // "current" holds no value until the first read lands

      await selectById(get(settings).selectionId);

      // Only after a full read: TagFilter resets a tag missing from a loaded list.
      loaded.set(true);
    } catch (error) {
      notification.error("Loading sessions failed", (error as Error).message);

      await current.ready;

      fallBackToCurrent();
    }
  }

  async function add(session: Session) {
    lastDeleted.clear();

    await settings.init(); // lastSaved lives in storage - never compare against a default

    // Optional: a failed current-session read leaves the store undefined.
    if (!session?.windows?.length || !session.tabsNumber) {
      notification.error(
        "Open a tab before saving",
        "This session has no tabs",
      );

      return;
    }

    if (session.id === "current") {
      let result;

      try {
        result = await saveSession({ source: "popup", title: session.title });
      } catch (error) {
        notification.error("Save failed", (error as Error).message);

        return;
      }

      if (result.status === "empty") {
        notification.error(
          "Open a tab before saving",
          "This session has no tabs",
        );

        return;
      }

      if (result.status === "unchanged") {
        notification.error(
          "Change a tab before saving again",
          "Nothing changed since the last save",
        );

        return;
      }

      const generated = result.session;

      update((sessions) => {
        sessions.push(toSummary(generated));

        return sessions;
      });

      select(generated);

      notification.success("Session saved");

      return generated.id;
    }

    const generated = generateSession(session);

    try {
      await sessionStore.saveSession(generated);
    } catch (error) {
      notification.error("Save failed", (error as Error).message);

      return;
    }

    update((sessions) => {
      sessions.push(toSummary(generated));

      notify(sessions, generated.id);

      return sessions;
    });

    select(generated);

    notification.success("Session saved");

    return generated.id;
  }

  async function addBackup(imported: Session[]) {
    if (!imported.length) return;

    let added: Session[];

    try {
      added = await sessionStore.saveSessions(imported);
    } catch (error) {
      notification.error("Import failed", (error as Error).message);

      return;
    }

    // Nothing added: a broadcast would still drop other contexts' delete undo.
    if (added.length) {
      lastDeleted.clear();

      update((sessions) => {
        const merged = [...sessions, ...added.map(toSummary)];

        notify(merged);

        return merged;
      });
    }

    notification.success(
      `Imported ${added.length}, skipped ${imported.length - added.length}`,
    );
  }

  async function put(target: Session) {
    if (target.id === "current") {
      log.error("put: refusing to write the current session");

      return;
    }

    if (!target.windows.length || !target.tabsNumber) return remove(target);

    lastDeleted.clear();

    target.dateModified = Date.now();

    try {
      await sessionStore.updateSession(target);
    } catch (error) {
      notification.error("Update failed", (error as Error).message);

      return;
    }

    update((sessions) => {
      const index = sessions.findIndex((session) => session.id === target.id);

      if (index === -1) {
        log.error("put: session not in store", target.id);
        return sessions;
      }

      sessions[index] = toSummary(target);

      notify(sessions, target.id);

      return sessions;
    });

    // Only while still selected: the target may be a snapshot taken before the selection moved.
    // Set directly: selectById would supersede a newer selection still hydrating.
    if (get(selection)?.id === target.id) selection.set(target);

    notification.success_info("Session updated");
  }

  // Metadata edits merge into the stored record: a caller's snapshot may predate another context's tab removal or delete.
  async function patch(
    id: UUID,
    fields: Partial<Pick<Session, "title" | "tag">>,
  ) {
    lastDeleted.clear();

    let patched: Session | undefined;

    try {
      patched = await sessionStore.patchSession(id, {
        ...fields,
        dateModified: Date.now(),
      });
    } catch (error) {
      notification.error("Update failed", (error as Error).message);

      return;
    }

    if (!patched)
      return notification.error(
        "Session no longer exists",
        "Nothing to update",
      );

    update((sessions) => {
      const index = sessions.findIndex((session) => session.id === id);

      if (index === -1) {
        log.error("patch: session not in store", id);
        return sessions;
      }

      sessions[index] = toSummary(patched);

      notify(sessions, id);

      return sessions;
    });

    if (get(selection)?.id === id) selection.set(patched);

    notification.success_info("Session updated");
  }

  async function replaceTag(from: string, to?: string) {
    let renamed: SessionSummary[];

    try {
      renamed = await sessionStore.replaceTag(from, to);
    } catch (error) {
      notification.error("Tag update failed", (error as Error).message);

      return false;
    }

    // Nothing retagged: a broadcast would still drop other contexts' delete undo.
    if (!renamed.length) return true;

    lastDeleted.clear();

    const byId = new Map(renamed.map((session) => [session.id, session]));

    update((sessions) => {
      const next = sessions.map((session) => byId.get(session.id) ?? session);

      // The selection is re-read so an open view drops the old tag name.
      notify(next, get(settings).selectionId);

      return next;
    });

    return true;
  }

  let timeout: NodeJS.Timeout;

  async function filter(query: string) {
    if (timeout) clearTimeout(timeout);

    const result = await new Promise<SessionSummary[]>((resolve, reject) => {
      timeout = setTimeout(async () => {
        if (!query) return reject(new Error("There is no search query"));

        const sessions = await sessionStore.filterSessions(query);

        if (!sessions.length)
          return reject(new Error("There are no saved sessions"));

        resolve(sessions);
      }, 250);
    });

    return result;
  }

  async function remove(target: SessionSummary) {
    if (!target || !target.id || target.id === "current")
      return notification.error("Select a session first", "Nothing to delete");

    const index = get({ subscribe }).findIndex(
      (session) => session.id === target.id,
    );

    if (index === -1) {
      notification.error("Select a session first", "Nothing to delete");

      return;
    }

    lastDeleted.clear();

    let snapshot: Session | undefined;

    try {
      snapshot = await sessionStore.hydrate(target);
    } catch {
      snapshot = undefined;
    }

    try {
      await sessionStore.deleteSession(target);
    } catch (error) {
      notification.error("Delete failed", (error as Error).message);

      return;
    }

    const { lastSaved } = get(settings);
    const clearedGuard = target.id === lastSaved.id ? lastSaved : undefined;

    if (snapshot) lastDeleted.remember(snapshot, clearedGuard);

    if (clearedGuard) settings.changeSetting("lastSaved", { signature: "" });

    // Re-resolved after the await: a dbChanged broadcast can replace the list mid-delete.
    update((sessions) => {
      const remaining = sessions.filter((session) => session.id !== target.id);

      notify(remaining);

      return remaining;
    });

    notification.set({
      type: "warning",
      msg: "Session deleted",
      duration: 7000,
      action: snapshot
        ? {
            label: "Undo",
            run: () => queued(() => undoRemove(target.id)),
          }
        : undefined,
    });
  }

  async function undoRemove(id: SessionSummary["id"]) {
    // A delete queued before the click replaced the snapshot with another session.
    if (lastDeleted.peek()?.session.id !== id) return;

    let deleted: DeletedSession | undefined;

    try {
      deleted = await lastDeleted.restore((session) =>
        sessionStore.saveSession(session),
      );
    } catch (error) {
      const detail = (error as Error).message;

      log.error("undo failed:", detail);

      notification.set({
        type: "error",
        msg: "Undo failed",
        detail,
        duration: 7000,
        // Another context's change during the save drops the snapshot: nothing left to retry.
        action: lastDeleted.peek()
          ? { label: "Retry", run: () => queued(() => undoRemove(id)) }
          : undefined,
      });

      return;
    }

    if (!deleted) return;

    const restored = deleted.session;

    // Only while still cleared: a save since the delete wrote a newer guard.
    if (deleted.lastSaved && !get(settings).lastSaved.signature)
      settings.changeSetting("lastSaved", deleted.lastSaved);

    update((sessions) => {
      sessions.push(toSummary(restored));

      notify(sessions, restored.id);

      return sessions;
    });

    await select(restored);

    notification.success("Session restored");
  }

  async function removeAll() {
    lastDeleted.clear();

    const length = get({ subscribe }).length;

    if (!length) {
      notification.error("Save a session first", "Nothing to delete");
      return;
    }

    try {
      await sessionStore.deleteSessions();
    } catch (error) {
      notification.error("Delete failed", (error as Error).message);

      return;
    }

    settings.changeSetting("lastSaved", { signature: "" });
    settings.changeSetting("lastAutoSaved", "");

    set([]); //Empty the array, no longer needed

    select(get(currentSession));

    notification.success_warning("All sessions deleted");

    notify([]);
  }

  async function select(session: SessionSummary) {
    // Callers fall back to currentSession, which is undefined if its read failed.
    if (!session) return;

    settings.changeSetting("selectionId", session.id);

    // A superseded or failed selection must not be broadcast to other contexts.
    if (await selectById(session.id)) notify(get({ subscribe }), session.id);
  }

  async function deleteTab(windowIndex: number, tab?: BrowserTab) {
    const target = get(selection);

    if (!target) return;

    removeTab(target, windowIndex, tab);

    selection.set(target);

    if (target.id === "current") {
      currentSession.set(target);

      return;
    }

    await put(target);

    if (!target.windows.length || !target.tabsNumber)
      await select(get(currentSession));
  }

  // This view only: a local read error must not replace the selection other contexts share.
  function fallBackToCurrent() {
    selection.set(get(currentSession));
  }

  let selecting = 0;

  // Without a call to changeSetting - this is used in certain area where we do not need to save storage.
  // Resolves true only when the requested session became the selection.
  async function selectById(selectionId: "current" | UUID) {
    const request = ++selecting; // hydrates overlap: only the last request may land

    if (selectionId === "current") {
      selection.set(get(currentSession));

      return true;
    }

    const summary = get({ subscribe }).find(
      (session) => session.id === selectionId,
    );

    if (summary) {
      try {
        const session = await sessionStore.hydrate(summary);

        if (request !== selecting) return false;

        selection.set(session);

        return true;
      } catch (error) {
        log.error("select failed:", error);

        if (request !== selecting) return false;
      }
    }

    fallBackToCurrent();

    return false;
  }

  function notify(sessions: SessionSummary[], selectedId?: UUID | "current") {
    sendMessage({ message: "dbChanged", sessions, selectedId });
  }

  browser.runtime.onMessage.addListener((request: unknown) => {
    const message = request as Message;

    if (message.message === "dbChanged") {
      // Another context mutated the store; undoing now could resurrect over its change.
      lastDeleted.clear();
      set(message.sessions);

      if (!message.selectedId) return;

      selectById(message.selectedId);
    }
  });

  return {
    subscribe,
    add: (session: Session) => queued(() => add(session)),
    addBackup: (sessions: Session[]) => queued(() => addBackup(sessions)),
    put: (target: Session) => queued(() => put(target)),
    patch: (id: UUID, fields: Partial<Pick<Session, "title" | "tag">>) =>
      queued(() => patch(id, fields)),
    replaceTag: (from: string, to?: string) =>
      queued(() => replaceTag(from, to)),
    filter,
    remove: (target: SessionSummary) => queued(() => remove(target)),
    removeAll: () => queued(removeAll),
    removeTab: (windowIndex: number, tab?: BrowserTab) =>
      queued(() => deleteTab(windowIndex, tab)),
    busy: { subscribe: busy.subscribe },
    loaded: { subscribe: loaded.subscribe },
    selection: {
      subscribe: selection.subscribe,
      select,
      selectById,
      update: selection.update,
    },
  };
})();

export const filtered = (() => {
  let currentQuery = "";
  let currentSort: FilterOptions["sortMethod"] | undefined;
  let currentTagsFilter: FilterOptions["tagsFilter"] | undefined;
  let filteredList: SessionSummary[] = [];
  let generation = 0;

  const { subscribe } = derived(
    [sessions, filterOptions],
    ([$sessions, $filterOptions], set: (val: SessionSummary[]) => void) => {
      const { query, tagsFilter, sortMethod } = $filterOptions;

      /*
       * The query result is cached because sessions.filter rescans every record in
       * the database. It may only be reused when the query is unchanged and this run
       * was triggered by a sort or tag change - an identical set of options means the
       * run came from sessions instead, so the cache no longer reflects the store.
       */
      const reuseCache =
        query === currentQuery &&
        (sortMethod !== currentSort || tagsFilter !== currentTagsFilter);

      currentQuery = query;
      currentSort = sortMethod;
      currentTagsFilter = tagsFilter;

      if (!query) {
        generation++; // drops any query still in flight

        set(filterTagsAndSort($sessions, sortMethod, tagsFilter));

        return;
      }

      if (reuseCache)
        return set(filterTagsAndSort(filteredList, sortMethod, tagsFilter));

      const request = ++generation;

      sessions.filter(query.trim().toLowerCase()).then(
        (val) => {
          if (request !== generation) return;

          filteredList = val;

          set(filterTagsAndSort(filteredList, sortMethod, tagsFilter));
        },
        () => {
          if (request !== generation) return;

          filteredList = []; // a sort change would republish the previous query's results

          set([]);
        },
      );
    },
  );

  return { subscribe };
})();

export const tags = derived(sessions, ($sessions) => {
  const tagsList: Record<string, number> = {};

  for (const session of $sessions) {
    if (session.tag) {
      tagsList[session.tag] = (tagsList[session.tag] ?? 0) + 1;
    }
  }

  return tagsList;
});

/* True while the current session still matches what was last saved from it -
   the save action stays disabled until a window or tab changes. */
export const currentSessionSaved = derived(
  [currentSession, settings],
  ([$current, $settings]) =>
    !!$settings.lastSaved.signature &&
    sessionSignature($current) === $settings.lastSaved.signature,
);
