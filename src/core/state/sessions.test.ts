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
  saveSession: vi.fn(),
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
  return mocks.sendMessage.mock.calls.map(
    ([message]) => (message as { selectedId?: string }).selectedId,
  );
}

async function loadStores() {
  const state = await import("@/core/state");

  await vi.waitFor(() => expect(get(state.sessions.loaded)).toBe(true));

  mocks.sendMessage.mockClear();

  return state;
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

  it("finishes and reports the error when the list cannot be read", async () => {
    mocks.iterateSessions.mockRejectedValue(new Error("corrupt"));

    const { sessions, notification } = await import("@/core/state");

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
    expect(broadcasts()).toEqual(["b"]);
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
