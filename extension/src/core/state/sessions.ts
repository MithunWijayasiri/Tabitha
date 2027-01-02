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
  countSites,
  isExtensionViewed,
  log,
  saveSession,
  createSerializer,
  type Message,
} from "@/core/utils";
import {
  createCurrentSessionReader,
  type CurrentSessionReader,
} from "./currentSession";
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

  let started = false;
  let current: CurrentSessionReader | undefined;

  function start() {
    if (started) return;

    started = true;

    /*
     * Only contexts that render the session list start this reader (popup / full
     * view). The options page imports this store for commands without querying tabs
     * or holding open the seven tab/window listeners.
     */
    current = createCurrentSessionReader({
      store: currentSession,

      read: async () => {
        await settings.init(); // the filters come from storage - never from the defaults

        const { excludePinned, urlFilterList, currentWindowOnly } =
          get(settings);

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

    browser.runtime.onMessage.addListener(onMessage);

    load();
  }

  async function load() {
    try {
      await settings.init(); // to fix inconsistent behaviour with FF and Chrome - need to check

      // Every view opens on the current session; selectionId only keeps open views in step.
      // Reset before the list renders, so a click made while it loads still wins.
      if (get(settings).selectionId !== "current") {
        settings.changeSetting("selectionId", "current");
      }

      await sessionStore.iterateSessions("dateSaved", set);

      await current?.ready; // "current" holds no value until the first read lands

      await selectById(get(settings).selectionId);

      // Only after a full read: TagFilter resets a tag missing from a loaded list.
      loaded.set(true);
    } catch (error) {
      notification.error("Loading sessions failed", (error as Error).message);

      await current?.ready;

      fallBackToCurrent();
    }
  }

  async function add(session: Session) {
    lastDeleted.clear();

    await settings.init(); // lastSaved lives in storage - never compare against a default

    if (session?.id === "current") {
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
      const summary = toSummary(generated);

      if (started) {
        update((sessions) =>
          sessions.some((item) => item.id === summary.id)
            ? sessions
            : [...sessions, summary],
        );

        select(generated);
      }

      notification.success("Session saved");

      return generated.id;
    }

    // Optional: a failed current-session read leaves the store undefined.
    if (!session?.windows?.length || !session.tabsNumber) {
      notification.error(
        "Open a tab before saving",
        "This session has no tabs",
      );

      return;
    }

    const generated = generateSession(session);

    try {
      await sessionStore.saveSession(generated);
    } catch (error) {
      notification.error("Save failed", (error as Error).message);

      return;
    }

    const summary = toSummary(generated);

    if (started) {
      update((sessions) => [...sessions, summary]);

      settings.changeSetting("selectionId", generated.id);
      selection.set(generated);
    }

    sendMessage({
      message: "sessionSaved",
      session: summary,
      selectedId: generated.id,
    });

    notification.success("Session saved");

    return generated.id;
  }

  /** False when the write failed. */
  async function addBackup(imported: Session[]) {
    let added: Session[];

    try {
      added = await sessionStore.saveSessions(imported);
    } catch (error) {
      notification.error("Import failed", (error as Error).message);

      return false;
    }

    // Nothing added: a broadcast would still drop other contexts' delete undo.
    if (added.length) {
      lastDeleted.clear();

      if (started) update((sessions) => [...sessions, ...added.map(toSummary)]);

      sendMessage({ message: "sessionsReload" });
    }

    notification.success(
      `Imported ${added.length}, skipped ${imported.length - added.length}`,
    );

    return true;
  }

  // `announce` runs once the write lands.
  async function put(
    target: Session,
    announce = () => notification.success_info("Session updated"),
  ) {
    if (target.id === "current") {
      log.error("put: refusing to write the current session");

      return;
    }

    if (!target.windows.length || !target.tabsNumber) return remove(target);

    lastDeleted.clear();

    target.dateModified = Date.now();
    target.sites = countSites(target.windows);

    try {
      await sessionStore.updateSession(target);
    } catch (error) {
      notification.error("Update failed", (error as Error).message);

      return;
    }

    const summary = toSummary(target);

    if (started) {
      update((sessions) => {
        const index = sessions.findIndex((session) => session.id === target.id);

        if (index === -1) {
          log.error("put: session not in store", target.id);
          return sessions;
        }

        sessions[index] = summary;

        return sessions;
      });

      // Only while still selected: the target may be a snapshot taken before the selection moved.
      // Set directly: selectById would supersede a newer selection still hydrating.
      if (get(selection)?.id === target.id) selection.set(target);
    }

    sendMessage({ message: "sessionUpdated", session: summary });

    announce();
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

    const summary = toSummary(patched);

    if (started) {
      update((sessions) => {
        const index = sessions.findIndex((session) => session.id === id);

        if (index === -1) {
          log.error("patch: session not in store", id);
          return sessions;
        }

        sessions[index] = summary;

        return sessions;
      });

      if (get(selection)?.id === id) selection.set(patched);
    }

    sendMessage({ message: "sessionUpdated", session: summary });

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

    if (started) {
      const byId = new Map(renamed.map((session) => [session.id, session]));

      update((sessions) =>
        sessions.map((session) => byId.get(session.id) ?? session),
      );
    }

    // The selection is re-read so an open view drops the old tag name.
    sendMessage({ message: "sessionsReload", reselect: true });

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

    // Re-resolved after the await: a broadcast can change the list mid-delete.
    update((sessions) =>
      sessions.filter((session) => session.id !== target.id),
    );

    sendMessage({ message: "sessionsDeleted", ids: [target.id] });

    notification.set({
      type: "warning",
      msg: "Session deleted",
      duration: 7000,
      action: snapshot
        ? {
            label: "Undo",
            run: () => queued(() => undoRemove(snapshot)),
          }
        : undefined,
    });
  }

  // Writes the snapshot an Undo button stands for, offering Retry when the write fails.
  async function restoreSnapshot(
    snapshot: Session,
    save: (session: Session) => Promise<unknown>,
    retry: () => Promise<void>,
  ): Promise<DeletedSession | undefined> {
    // A removal queued before the click replaced the snapshot with a newer one.
    if (lastDeleted.peek()?.session !== snapshot) return;

    try {
      return await lastDeleted.restore(save);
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
          ? { label: "Retry", run: () => queued(retry) }
          : undefined,
      });
    }
  }

  async function undoRemove(snapshot: Session) {
    const deleted = await restoreSnapshot(
      snapshot,
      (session) => sessionStore.saveSession(session),
      () => undoRemove(snapshot),
    );

    if (!deleted) return;

    const restored = deleted.session;

    // Only while still cleared: a save since the delete wrote a newer guard.
    if (deleted.lastSaved && !get(settings).lastSaved.signature)
      settings.changeSetting("lastSaved", deleted.lastSaved);

    const summary = toSummary(restored);

    if (started) {
      update((sessions) => [...sessions, summary]);

      settings.changeSetting("selectionId", restored.id);
      selection.set(restored);
    }

    sendMessage({
      message: "sessionSaved",
      session: summary,
      selectedId: restored.id,
    });

    notification.success("Session restored");
  }

  async function undoRemoveTabs(
    snapshot: Session,
    written: Session,
    removed: "Tab" | "Window",
  ) {
    let reverted = false;

    const restored = await restoreSnapshot(
      snapshot,
      async (session) => {
        reverted = await sessionStore.revertSession(written, session);
      },
      () => undoRemoveTabs(snapshot, written, removed),
    );

    if (!restored) return;

    // Another view's change can be stored before its message arrives here.
    if (!reverted)
      return notification.error(
        "Undo skipped",
        "The session changed in another view",
      );

    const summary = toSummary(snapshot);

    if (started) {
      update((sessions) =>
        sessions.map((session) =>
          session.id === summary.id ? summary : session,
        ),
      );

      // The selection may have moved since the removal.
      if (get(selection)?.id === snapshot.id) selection.set(snapshot);
    }

    sendMessage({ message: "sessionUpdated", session: summary });

    notification.success(`${removed} restored`);
  }

  async function removeAll() {
    lastDeleted.clear();

    let count: number;

    try {
      count = await sessionStore.count();
    } catch (error) {
      notification.error("Delete failed", (error as Error).message);

      return;
    }

    if (!count) {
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

    if (started) {
      set([]); //Empty the array, no longer needed

      if (get(settings).selectionId !== "current")
        settings.changeSetting("selectionId", "current");

      selection.set(get(currentSession));
    }

    notification.success_warning("All sessions deleted");

    sendMessage({ message: "sessionsReload" });
  }

  async function select(session: SessionSummary) {
    // Callers fall back to currentSession, which is undefined if its read failed.
    if (!session) return;

    settings.changeSetting("selectionId", session.id);

    // A superseded or failed selection must not be broadcast to other contexts.
    if (await selectById(session.id))
      sendMessage({ message: "selectionChanged", selectedId: session.id });
  }

  async function deleteTab(windowIndex: number, tab?: BrowserTab) {
    const target = get(selection);

    if (!target) return;

    const before = structuredClone(target);

    removeTab(target, windowIndex, tab);

    // Already gone, as after a double click: nothing to write or undo.
    if (target.tabsNumber === before.tabsNumber) return;

    selection.set(target);

    if (target.id === "current") {
      currentSession.set(target);

      return;
    }

    const removed = tab ? "Tab" : "Window";

    // Emptying the session deletes it instead, which offers its own Undo.
    await put(target, () => {
      const written = structuredClone(target);

      lastDeleted.remember(before);

      notification.set({
        type: "warning",
        msg: `${removed} removed`,
        duration: 7000,
        action: {
          label: "Undo",
          run: () => queued(() => undoRemoveTabs(before, written, removed)),
        },
      });
    });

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

  // Re-reads the selection without claiming a request: a selection still hydrating must win.
  async function refreshSelection() {
    const id = get(selection)?.id;

    if (!id || id === "current") return;

    const request = selecting;
    const summary = get({ subscribe }).find((session) => session.id === id);

    let session: Session | undefined;

    try {
      if (summary) session = await sessionStore.hydrate(summary);
    } catch (error) {
      log.error("refresh failed:", error);
    }

    if (request !== selecting || get(selection)?.id !== id) return;

    if (session) selection.set(session);
    else fallBackToCurrent();
  }

  function onMessage(request: unknown) {
    const message = request as Message;

    if (message.message === "sessionSaved") {
      // Another context mutated the store; undoing now could resurrect over its change.
      lastDeleted.clear();

      update((sessions) =>
        sessions.some((session) => session.id === message.session.id)
          ? sessions
          : [...sessions, message.session],
      );

      if (message.selectedId) selectById(message.selectedId);
    } else if (message.message === "sessionUpdated") {
      lastDeleted.clear();

      update((sessions) => {
        const index = sessions.findIndex(
          (session) => session.id === message.session.id,
        );

        if (index === -1) return sessions;

        const next = [...sessions];
        next[index] = message.session;

        return next;
      });

      if (get(selection)?.id === message.session.id) refreshSelection();
    } else if (message.message === "sessionsDeleted") {
      lastDeleted.clear();

      const deleted = new Set<SessionSummary["id"]>(message.ids);

      update((sessions) =>
        sessions.filter((session) => !deleted.has(session.id)),
      );

      const selected = get(selection);

      if (selected && selected.id !== "current" && deleted.has(selected.id))
        fallBackToCurrent();
    } else if (message.message === "selectionChanged") {
      selectById(message.selectedId);
    } else if (message.message === "sessionsReload") {
      lastDeleted.clear();

      sessionStore.iterateSessions("dateSaved", set).then(
        () => {
          const selected = get(selection);

          if (!selected || selected.id === "current") return;

          if (message.reselect) {
            refreshSelection();
            return;
          }

          const exists = get({ subscribe }).some(
            (session) => session.id === selected.id,
          );

          if (!exists) fallBackToCurrent();
        },
        (error) => log.error("reload failed:", error),
      );
    }
  }

  return {
    subscribe,
    start,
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
