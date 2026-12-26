import { beforeEach, describe, expect, it, vi } from "vitest";
import { get } from "svelte/store";
import type { Session, SessionSummary } from "@/core/types";
import browser from "webextension-polyfill";

const mocks = vi.hoisted(() => ({
  sendMessage: vi.fn<(message: unknown) => Promise<void>>(),
  iterateSessions: vi.fn(),
  hydrate: vi.fn(),
  filterSessions: vi.fn(),
  deleteSession: vi.fn(),
  deleteSessions: vi.fn(),
  saveSession: vi.fn(),
  updateSession: vi.fn(),
  revertSession: vi.fn(),
  count: vi.fn(),
}));

vi.mock("webextension-polyfill", () => {
  const event = () => ({ addListener: vi.fn(), removeListener: vi.fn() });

  const browser = {
    runtime: {
      getURL: (path: string) => `chrome-extension://test/${path}`,
      sendMessage: mocks.sendMessage,
      onMessage: event(),
    },
    storage: {
      local: {
        get: vi.fn(async (defaults: unknown) =>
          typeof defaults === "object" ? defaults : {},
        ),
        set: vi.fn(async () => {}),
        onChanged: event(),
      },
    },
    windows: { WINDOW_ID_NONE: -1, onFocusChanged: event() },
    tabs: {
      onCreated: event(),
      onUpdated: event(),
      onActivated: event(),
      onMoved: event(),
      onDetached: event(),
      onRemoved: event(),
    },
  };

  return { default: browser, ...browser };
});

// Reached through the utils barrel; .svelte files do not compile under vitest here.
vi.mock("@/core/components", () => ({}));

vi.mock("@utils/database", () => ({
  sessionStore: mocks,
  toSummary: ({ windows, ...summary }: Session) => ({
    ...summary,
    windowsNumber: windows.length,
  }),
}));

vi.mock("@/core/utils/getSession", () => ({
  getSession: vi.fn(async () => ({
    id: "current",
    title: "Current session",
    windows: [],
    windowsNumber: 0,
    tabsNumber: 0,
  })),
  getTabs: vi.fn(),
}));

const a = { id: "a", title: "A", dateSaved: 1 } as unknown as SessionSummary;
const b = { id: "b", title: "B", dateSaved: 2 } as unknown as SessionSummary;

function broadcasts() {
  return mocks.sendMessage.mock.calls.map(([message]) => message);
}

async function loadStores() {
  const state = await import("@/core/state");

  state.sessions.start();

  await vi.waitFor(() => expect(get(state.sessions.loaded)).toBe(true));

  mocks.sendMessage.mockClear();

  return state;
}

function getMessageListener() {
  return vi.mocked(browser.runtime.onMessage.addListener).mock.calls[0]![0];
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubGlobal("document", {
    addEventListener: vi.fn(),
    visibilityState: "visible",
    location: { href: "chrome-extension://test/popup/index.html" },
  });
  vi.stubGlobal("__EXT_VER__", "0.0.0");

  mocks.sendMessage.mockResolvedValue(undefined);
  mocks.revertSession.mockResolvedValue(true);
  mocks.iterateSessions.mockImplementation(
    async (_index: string, callback: (list: SessionSummary[]) => void) =>
      callback([a, b]),
  );
  mocks.hydrate.mockImplementation(async (summary: SessionSummary) => ({
    ...summary,
    windows: [],
  }));
});

describe("load", () => {
  it("opens on the current session, not the one selected last time", async () => {
    vi.mocked(browser.storage.local.get).mockImplementation(async (keys) => ({
      ...(keys as object),
      "tabitha.selectionId": "a",
    }));

    const { sessions, settings } = await loadStores();

    expect(get(sessions.selection).id).toBe("current");
    expect(get(settings).selectionId).toBe("current");
  });

  it("skips writing selectionId when it is already current", async () => {
    vi.mocked(browser.storage.local.get).mockImplementation(async (keys) => ({
      ...(keys as object),
      "tabitha.selectionId": "current",
    }));

    const { sessions, settings } = await loadStores();

    expect(get(sessions.selection).id).toBe("current");
    expect(get(settings).selectionId).toBe("current");
    expect(browser.storage.local.set).not.toHaveBeenCalledWith(
      expect.objectContaining({ "tabitha.selectionId": "current" }),
    );
  });

  it("does not read sessions or attach listeners until start is called", async () => {
    const { sessions } = await import("@/core/state");

    expect(mocks.iterateSessions).not.toHaveBeenCalled();
    expect(browser.runtime.onMessage.addListener).not.toHaveBeenCalled();
    expect(browser.windows.onFocusChanged.addListener).not.toHaveBeenCalled();
    expect(browser.tabs.onCreated.addListener).not.toHaveBeenCalled();
    expect(browser.tabs.onUpdated.addListener).not.toHaveBeenCalled();
    expect(browser.tabs.onActivated.addListener).not.toHaveBeenCalled();
    expect(browser.tabs.onMoved.addListener).not.toHaveBeenCalled();
    expect(browser.tabs.onDetached.addListener).not.toHaveBeenCalled();
    expect(browser.tabs.onRemoved.addListener).not.toHaveBeenCalled();

    sessions.start();

    await vi.waitFor(() => expect(get(sessions.loaded)).toBe(true));
    expect(mocks.iterateSessions).toHaveBeenCalledTimes(1);
    expect(browser.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
    expect(browser.tabs.onUpdated.addListener).toHaveBeenCalledTimes(1);
  });

  it("finishes and reports the error when the list cannot be read", async () => {
    mocks.iterateSessions.mockRejectedValue(new Error("corrupt"));

    const { sessions, notification } = await import("@/core/state");

    sessions.start();

    await vi.waitFor(() =>
      expect(get(notification)).toMatchObject({
        type: "error",
        detail: "corrupt",
      }),
    );
    await vi.waitFor(() => expect(get(sessions.selection)?.id).toBe("current"));

    // TagFilter resets the shared tag filter once the list counts as loaded.
    expect(get(sessions.loaded)).toBe(false);
  });
});

describe("selection", () => {
  it("keeps the last requested session when an earlier hydrate is slower", async () => {
    const { sessions } = await loadStores();

    let finishA!: () => void;

    mocks.hydrate.mockImplementationOnce(
      (summary: SessionSummary) =>
        new Promise((resolve) => {
          finishA = () => resolve({ ...summary, windows: [] });
        }),
    );

    const first = sessions.selection.select(a);
    await sessions.selection.select(b);
    finishA();
    await first;

    expect(get(sessions.selection).id).toBe("b");
    expect(broadcasts()).toEqual([
      { message: "selectionChanged", selectedId: "b" },
    ]);
  });

  it("broadcasts selectionChanged without a sessions array", async () => {
    const { sessions } = await loadStores();

    await sessions.selection.select(a);

    expect(broadcasts()).toEqual([
      { message: "selectionChanged", selectedId: "a" },
    ]);
    expect(broadcasts()[0]).not.toHaveProperty("sessions");
  });

  it("falls back to the current session in this view only when hydrate fails", async () => {
    const { sessions, settings } = await loadStores();

    mocks.hydrate.mockRejectedValueOnce(new Error("not found"));

    await sessions.selection.select(a);

    expect(get(sessions.selection).id).toBe("current");
    expect(get(settings).selectionId).toBe("a");
    expect(broadcasts()).toEqual([]);
  });
});

describe("undo", () => {
  it("does not restore another session deleted while Retry was showing", async () => {
    const { sessions, notification } = await loadStores();

    await sessions.remove(a);

    mocks.saveSession.mockRejectedValueOnce(new Error("quota"));
    await get(notification).action!.run();

    const retry = get(notification).action!;
    expect(retry.label).toBe("Retry");

    const deletingB = sessions.remove(b);
    await retry.run();
    await deletingB;

    expect(mocks.saveSession).toHaveBeenCalledTimes(1);
    expect(get(notification).msg).toBe("Session deleted");
  });

  it("restores the session when Retry succeeds", async () => {
    const { sessions, notification } = await loadStores();

    await sessions.remove(a);

    mocks.saveSession.mockRejectedValueOnce(new Error("quota"));
    await get(notification).action!.run();
    await get(notification).action!.run();

    expect(get(sessions).map(({ id }) => id)).toContain("a");
    expect(get(notification).msg).toBe("Session restored");
    expect(broadcasts()).toEqual([
      { message: "sessionsDeleted", ids: ["a"] },
      {
        message: "sessionSaved",
        session: expect.objectContaining({ id: "a" }),
        selectedId: "a",
      },
    ]);
  });
});

describe("undo of a tab or window removal", () => {
  const tab = (title: string) => ({ title, url: `https://${title}.test/` });

  async function selectTwoWindows() {
    mocks.hydrate.mockImplementation(async (summary: SessionSummary) => ({
      ...summary,
      dateModified: 1,
      windowsNumber: 2,
      tabsNumber: 3,
      windows: [{ tabs: [tab("one"), tab("two")] }, { tabs: [tab("three")] }],
    }));

    const state = await loadStores();

    await state.sessions.selection.select(a);
    mocks.sendMessage.mockClear();

    return state;
  }

  const titles = (session: Session) =>
    session.windows.map((window) => window.tabs!.map(({ title }) => title));

  it("puts a removed tab back and tells the other views", async () => {
    const { sessions, notification } = await selectTwoWindows();

    const [first] = get(sessions.selection).windows;
    await sessions.removeTab(0, first!.tabs![1]);

    expect(get(notification).msg).toBe("Tab removed");

    await get(notification).action!.run();

    const selected = get(sessions.selection);
    expect(titles(selected)).toEqual([["one", "two"], ["three"]]);
    expect(selected.dateModified).toBe(1);
    // Expects the record as the removal wrote it, and puts back the earlier one.
    const [written, previous] = mocks.revertSession.mock.lastCall!;
    expect(titles(written)).toEqual([["one"], ["three"]]);
    expect(previous).toBe(selected);
    expect(get(sessions)[0]).toMatchObject({ id: "a", tabsNumber: 3 });
    expect(get(notification).msg).toBe("Tab restored");
    expect(broadcasts().at(-1)).toMatchObject({ message: "sessionUpdated" });
  });

  it("recounts the row's sites after a removal", async () => {
    const { sessions } = await selectTwoWindows();

    await sessions.removeTab(0);

    expect(get(sessions)[0]!.sites).toEqual([
      { domain: "three.test", count: 1 },
    ]);
  });

  it("puts a removed window back without moving the selection", async () => {
    const { sessions, notification } = await selectTwoWindows();

    await sessions.removeTab(0);
    const undo = get(notification).action!;
    await sessions.selection.select(b);
    await undo.run();

    expect(get(sessions.selection).id).toBe("b");
    expect(titles(mocks.revertSession.mock.lastCall![1])).toEqual([
      ["one", "two"],
      ["three"],
    ]);
    expect(get(notification).msg).toBe("Window restored");
  });

  it("restores when Retry succeeds after a failed write", async () => {
    const { sessions, notification } = await selectTwoWindows();

    await sessions.removeTab(1);
    mocks.revertSession.mockRejectedValueOnce(new Error("quota"));
    await get(notification).action!.run();

    expect(get(notification).action!.label).toBe("Retry");
    expect(get(sessions.selection).windows).toHaveLength(1);

    await get(notification).action!.run();

    expect(get(sessions.selection).windows).toHaveLength(2);
  });

  it("does nothing once another view changed the sessions", async () => {
    const { sessions, notification } = await selectTwoWindows();

    await sessions.removeTab(0);
    getMessageListener()(
      { message: "sessionsDeleted", ids: ["b"] },
      {},
      vi.fn(),
    );
    await get(notification).action!.run();

    expect(mocks.revertSession).not.toHaveBeenCalled();
  });

  it("leaves a session alone that changed before its message arrived", async () => {
    const { sessions, notification } = await selectTwoWindows();

    await sessions.removeTab(0);
    mocks.sendMessage.mockClear();
    mocks.revertSession.mockResolvedValueOnce(false);
    await get(notification).action!.run();

    expect(get(notification).msg).toBe("Undo skipped");
    expect(get(notification).action).toBeUndefined();
    expect(get(sessions.selection).windows).toHaveLength(1);
    expect(get(sessions)[0]!.windowsNumber).toBe(1);
    expect(broadcasts()).toEqual([]);
  });

  it("offers no undo when the removal was not stored", async () => {
    const { sessions, notification } = await selectTwoWindows();

    mocks.updateSession.mockRejectedValueOnce(new Error("quota"));
    await sessions.removeTab(0);

    expect(get(notification).msg).toBe("Update failed");
    expect(get(notification).action).toBeUndefined();
  });

  it("offers to restore the whole session when the removal empties it", async () => {
    const { sessions, notification } = await selectTwoWindows();

    await sessions.removeTab(1);
    await sessions.removeTab(0);

    expect(mocks.deleteSession).toHaveBeenCalledTimes(1);
    expect(get(notification).msg).toBe("Session deleted");
  });

  it("ignores a tab that is already gone", async () => {
    const { sessions, notification } = await selectTwoWindows();

    const removed = get(sessions.selection).windows[0]!.tabs![1];
    await sessions.removeTab(0, removed);
    const undo = get(notification).action!;
    await sessions.removeTab(0, removed);
    await undo.run();

    expect(get(sessions.selection).tabsNumber).toBe(3);
    // The removal and its undo; the repeat wrote nothing.
    expect(mocks.updateSession).toHaveBeenCalledTimes(1);
    expect(mocks.revertSession).toHaveBeenCalledTimes(1);
  });
});

describe("removeAll", () => {
  it("uses sessionStore.count() and works before start()", async () => {
    mocks.count.mockResolvedValueOnce(2);
    mocks.deleteSessions.mockResolvedValueOnce(undefined);

    const { sessions, notification } = await import("@/core/state");

    await sessions.removeAll();

    expect(mocks.count).toHaveBeenCalledTimes(1);
    expect(mocks.deleteSessions).toHaveBeenCalledTimes(1);
    expect(mocks.iterateSessions).not.toHaveBeenCalled();
    expect(get(notification).msg).toBe("All sessions deleted");
    expect(broadcasts()).toEqual([{ message: "sessionsReload" }]);
  });
});

describe("incoming delta messages", () => {
  const c = { id: "c", title: "C", dateSaved: 3 } as unknown as SessionSummary;

  it("handles sessionSaved by appending (deduped), clearing undo, and selecting", async () => {
    const { sessions, notification } = await loadStores();
    const onMessage = getMessageListener();

    await sessions.remove(a);
    const undoAction = get(notification).action!;

    onMessage(
      { message: "sessionSaved", session: c, selectedId: "c" },
      {},
      () => {},
    );
    onMessage({ message: "sessionSaved", session: c }, {}, () => {});

    await vi.waitFor(() => expect(get(sessions.selection)?.id).toBe("c"));
    expect(get(sessions).map(({ id }) => id)).toEqual(["b", "c"]);

    await undoAction.run();
    expect(mocks.saveSession).not.toHaveBeenCalled();
  });

  it("handles sessionUpdated by replacing the item and re-hydrating when selected", async () => {
    const { sessions } = await loadStores();
    const onMessage = getMessageListener();

    await sessions.selection.select(a);
    mocks.hydrate.mockClear();

    const updated = { ...a, title: "A2" };
    onMessage({ message: "sessionUpdated", session: updated }, {}, () => {});

    await vi.waitFor(() => expect(get(sessions.selection)?.title).toBe("A2"));
    expect(get(sessions).find(({ id }) => id === a.id)?.title).toBe("A2");
    expect(mocks.hydrate).toHaveBeenCalledWith(updated);
  });

  it("handles sessionsDeleted by filtering and falling back to current when selected", async () => {
    const { sessions } = await loadStores();
    const onMessage = getMessageListener();

    await sessions.selection.select(a);

    onMessage({ message: "sessionsDeleted", ids: ["a"] }, {}, () => {});

    expect(get(sessions).map(({ id }) => id)).toEqual(["b"]);
    expect(get(sessions.selection)?.id).toBe("current");
  });

  it("handles selectionChanged without clearing delete undo", async () => {
    const { sessions, notification } = await loadStores();
    const onMessage = getMessageListener();

    await sessions.remove(a);
    const undoAction = get(notification).action!;

    onMessage({ message: "selectionChanged", selectedId: "b" }, {}, () => {});
    await vi.waitFor(() => expect(get(sessions.selection)?.id).toBe("b"));

    await undoAction.run();
    expect(mocks.saveSession).toHaveBeenCalledTimes(1);
    expect(get(sessions).map(({ id }) => id)).toContain("a");
  });

  it("handles sessionsReload with reselect and missing-selection fallback", async () => {
    const { sessions } = await loadStores();
    const onMessage = getMessageListener();

    await sessions.selection.select(a);
    mocks.hydrate.mockClear();

    mocks.iterateSessions.mockImplementationOnce(
      async (_index: string, callback: (list: SessionSummary[]) => void) =>
        callback([{ ...a, tag: "renamed" }, b]),
    );
    onMessage({ message: "sessionsReload", reselect: true }, {}, () => {});

    await vi.waitFor(() =>
      expect(get(sessions.selection)?.tag).toBe("renamed"),
    );

    mocks.iterateSessions.mockImplementationOnce(
      async (_index: string, callback: (list: SessionSummary[]) => void) =>
        callback([b]),
    );
    onMessage({ message: "sessionsReload" }, {}, () => {});

    await vi.waitFor(() => expect(get(sessions.selection)?.id).toBe("current"));
    expect(get(sessions).map(({ id }) => id)).toEqual(["b"]);
  });
});

describe("refreshing the selected session", () => {
  it.each([
    ["sessionUpdated", { message: "sessionUpdated", session: a }],
    ["sessionsReload", { message: "sessionsReload", reselect: true }],
  ])("does not supersede a pending selection on %s", async (_, message) => {
    const { sessions } = await loadStores();

    await sessions.selection.select(a);
    mocks.sendMessage.mockClear();

    let finishB!: () => void;

    mocks.hydrate.mockImplementationOnce(
      (summary: SessionSummary) =>
        new Promise((resolve) => {
          finishB = () => resolve({ ...summary, windows: [] });
        }),
    );

    const selecting = sessions.selection.select(b);
    getMessageListener()(message, {}, () => {});
    await vi.waitFor(() => expect(mocks.hydrate).toHaveBeenCalledTimes(3));
    finishB();
    await selecting;

    expect(get(sessions.selection).id).toBe("b");
    expect(broadcasts()).toEqual([
      { message: "selectionChanged", selectedId: "b" },
    ]);
  });

  it("drops a refresh that lands after a newer selection", async () => {
    const { sessions } = await loadStores();

    await sessions.selection.select(a);

    let finishRefresh!: () => void;

    mocks.hydrate.mockImplementationOnce(
      (summary: SessionSummary) =>
        new Promise((resolve) => {
          finishRefresh = () => resolve({ ...summary, windows: [] });
        }),
    );

    getMessageListener()(
      { message: "sessionUpdated", session: a },
      {},
      () => {},
    );
    await sessions.selection.select(b);
    finishRefresh();
    await Promise.resolve();

    expect(get(sessions.selection).id).toBe("b");
  });
});

describe("filtered", () => {
  it("stays empty when the sort changes after a query without matches", async () => {
    const { filtered, filterOptions } = await loadStores();

    let visible: SessionSummary[] = [];
    filtered.subscribe((list) => (visible = list));

    mocks.filterSessions.mockResolvedValueOnce([a]);
    filterOptions.update((options) => ({ ...options, query: "foo" }));
    await vi.waitFor(() => expect(visible).toEqual([a]));

    mocks.filterSessions.mockResolvedValueOnce([]);
    filterOptions.update((options) => ({ ...options, query: "foox" }));
    await vi.waitFor(() => expect(visible).toEqual([]));

    filterOptions.update((options) => ({ ...options, sortMethod: "oldest" }));

    expect(visible).toEqual([]);
  });
});

describe("live session listeners", () => {
  it("ignores unrelated tab updates and WINDOW_ID_NONE focus changes", async () => {
    vi.useFakeTimers();

    try {
      const { getSession } = await import("@/core/utils/getSession");

      await loadStores();
      vi.mocked(getSession).mockClear();

      const onUpdated = vi.mocked(browser.tabs.onUpdated.addListener).mock
        .calls[0]![0];
      const onFocusChanged = vi.mocked(
        browser.windows.onFocusChanged.addListener,
      ).mock.calls[0]![0];

      onUpdated(1, { status: "loading" }, {} as browser.Tabs.Tab);
      onUpdated(1, { audible: true }, {} as browser.Tabs.Tab);
      onFocusChanged(browser.windows.WINDOW_ID_NONE);
      await vi.advanceTimersByTimeAsync(100);
      expect(getSession).not.toHaveBeenCalled();

      onUpdated(1, { title: "Renamed" }, {} as browser.Tabs.Tab);
      await vi.advanceTimersByTimeAsync(100);
      expect(getSession).toHaveBeenCalledTimes(1);

      onFocusChanged(42);
      await vi.advanceTimersByTimeAsync(100);
      expect(getSession).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
