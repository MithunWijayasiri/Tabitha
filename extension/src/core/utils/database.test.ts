import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UUID } from "crypto";
import type { Session, SessionSummary } from "@/core/types";
import { sessionStore } from "./database";

vi.mock("webextension-polyfill", () => {
  const local = {
    get: vi.fn(async () => ({})),
    set: vi.fn(async () => {}),
    onChanged: { addListener: vi.fn() },
  };

  const browser = {
    runtime: { getURL: (path: string) => `chrome-extension://test/${path}` },
    storage: { local },
  };

  return { default: browser, storage: browser.storage };
});

const upgradeSessions = sessionStore.upgradeSessions as (
  db: unknown,
  oldVersion: number,
  newVersion: number,
  transaction: unknown,
) => Promise<void>;

function fakeCursor(records: Session[]) {
  const update = vi.fn();

  function at(index: number): unknown {
    if (index >= records.length) return undefined;

    return {
      value: records[index],
      update,
      continue: async () => at(index + 1),
    };
  }

  return { openCursor: async () => at(0), update };
}

function setDb(transaction: ReturnType<typeof vi.fn>) {
  (sessionStore as unknown as { dbPromise: unknown }).dbPromise =
    Promise.resolve({ transaction });
}

function fakeWriteStores(
  sessionsStore: Record<string, unknown>,
  summariesStore: Record<string, unknown>,
  done: Promise<void> = Promise.resolve(),
) {
  const transaction = vi.fn(() => ({
    objectStore: (name: "sessions" | "summaries") =>
      name === "sessions" ? sessionsStore : summariesStore,
    done,
  }));

  setDb(transaction);

  return transaction;
}

describe("iterateSessions", () => {
  function fakeDb(totalCount: number, summaries: SessionSummary[]) {
    const getAll = vi.fn(async () => [...summaries]);
    const index = vi.fn(() => ({ getAll }));
    const count = vi.fn(async () => totalCount);
    const transaction = vi.fn(() => ({
      objectStore: (name: "sessions" | "summaries") =>
        name === "sessions" ? { count } : { index },
    }));

    setDb(transaction);

    return { transaction, count, index, getAll };
  }

  const a = {
    id: "a",
    title: "A",
    windowsNumber: 1,
  } as unknown as SessionSummary;
  const b = {
    id: "b",
    title: "B",
    windowsNumber: 2,
  } as unknown as SessionSummary;

  it("reads summaries, counts sessions, and calls callback once", async () => {
    const { transaction, index } = fakeDb(3, [a, b]);
    const callback = vi.fn();

    const total = await sessionStore.iterateSessions("title", callback);

    expect(transaction).toHaveBeenCalledWith(
      ["sessions", "summaries"],
      "readonly",
    );
    expect(index).toHaveBeenCalledWith("title");
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith([a, b]);
    expect(total).toBe(3);
  });

  it("publishes an empty list for an empty store", async () => {
    fakeDb(0, []);
    const callback = vi.fn();

    await sessionStore.iterateSessions("dateSaved", callback);

    expect(callback).toHaveBeenCalledExactlyOnceWith([]);
  });
});

describe("write paths update sessions and summaries", () => {
  const session = {
    id: "a" as UUID,
    title: "A",
    windows: [{ id: 1, tabs: [] }],
  } as unknown as Session;
  const summary = {
    id: "a" as UUID,
    title: "A",
    windowsNumber: 1,
  } as unknown as SessionSummary;

  it("saveSession adds to both stores in one readwrite transaction", async () => {
    const sessionsAdd = vi.fn(async () => {});
    const summariesAdd = vi.fn(async () => {});
    const tx = fakeWriteStores({ add: sessionsAdd }, { add: summariesAdd });

    expect(await sessionStore.saveSession(session)).toBe("a");
    expect(tx).toHaveBeenCalledWith(["sessions", "summaries"], "readwrite");
    expect(sessionsAdd).toHaveBeenCalledWith(session);
    expect(summariesAdd).toHaveBeenCalledWith(summary);
  });

  it("updateSession puts to both stores in one readwrite transaction", async () => {
    const sessionsPut = vi.fn(async () => {});
    const summariesPut = vi.fn(async () => {});
    const tx = fakeWriteStores({ put: sessionsPut }, { put: summariesPut });

    await sessionStore.updateSession(session);

    expect(tx).toHaveBeenCalledWith(["sessions", "summaries"], "readwrite");
    expect(sessionsPut).toHaveBeenCalledWith(session);
    expect(summariesPut).toHaveBeenCalledWith(summary);
  });

  it("deleteSession deletes from both stores in one readwrite transaction", async () => {
    const sessionsDelete = vi.fn(async () => {});
    const summariesDelete = vi.fn(async () => {});
    const tx = fakeWriteStores(
      { delete: sessionsDelete },
      { delete: summariesDelete },
    );

    await sessionStore.deleteSession(summary);

    expect(tx).toHaveBeenCalledWith(["sessions", "summaries"], "readwrite");
    expect(sessionsDelete).toHaveBeenCalledWith("a");
    expect(summariesDelete).toHaveBeenCalledWith("a");
  });

  it("deleteSessions clears both stores in one readwrite transaction", async () => {
    const sessionsClear = vi.fn(async () => {});
    const summariesClear = vi.fn(async () => {});
    const tx = fakeWriteStores(
      { clear: sessionsClear },
      { clear: summariesClear },
    );

    await sessionStore.deleteSessions();

    expect(tx).toHaveBeenCalledWith(["sessions", "summaries"], "readwrite");
    expect(sessionsClear).toHaveBeenCalledTimes(1);
    expect(summariesClear).toHaveBeenCalledTimes(1);
  });
});

describe("write methods settle with their transaction", () => {
  const session = {
    id: "a",
    title: "A",
    windows: [{ id: 1, tabs: [] }],
  } as unknown as Session;

  const writes: [string, () => Promise<unknown>][] = [
    ["saveSession", () => sessionStore.saveSession(session)],
    ["saveSessions", () => sessionStore.saveSessions([session])],
    ["updateSession", () => sessionStore.updateSession(session)],
    ["patchSession", () => sessionStore.patchSession("a" as UUID, {})],
    ["revertSession", () => sessionStore.revertSession(session, session)],
    ["replaceTag", () => sessionStore.replaceTag("Old", "New")],
    [
      "deleteSession",
      () => sessionStore.deleteSession(session as unknown as SessionSummary),
    ],
    ["pruneAutosaves", () => sessionStore.pruneAutosaves(1, "new" as UUID)],
    ["deleteSessions", () => sessionStore.deleteSessions()],
  ];

  function fakeStore() {
    const request = async () => {};

    return {
      add: request,
      put: request,
      delete: request,
      clear: request,
      getKey: request,
      get: async () => session,
      index: () => ({
        count: async () => 2,
        iterate: async function* () {
          yield { value: session, update: request, delete: request };
        },
      }),
    };
  }

  function deferredDone() {
    let complete!: () => void;
    let abort!: (error: Error) => void;

    const done = new Promise<void>((resolve, reject) => {
      complete = resolve;
      abort = reject;
    });

    fakeWriteStores(fakeStore(), fakeStore(), done);

    return { complete, abort };
  }

  // A macrotask: every faked request has settled by then, only `done` is left.
  const requestsSettled = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    vi.stubGlobal("IDBKeyRange", { bound: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(writes)("%s stays pending until it completes", async (_, write) => {
    const { complete } = deferredDone();
    const settled = vi.fn();
    const result = write().finally(settled);

    await requestsSettled();
    expect(settled).not.toHaveBeenCalled();

    complete();
    await result;
  });

  it.each(writes)("%s rejects when it aborts", async (_, write) => {
    const { abort } = deferredDone();
    const result = expect(write()).rejects.toThrow("aborted");

    await requestsSettled();
    abort(new Error("aborted"));

    await result;
  });
});

describe("patchSession", () => {
  function fakeDb(stored?: Session) {
    const sessionsPut = vi.fn(async () => {});
    const summariesPut = vi.fn(async () => {});
    const tx = fakeWriteStores(
      { get: vi.fn(async () => stored), put: sessionsPut },
      { put: summariesPut },
    );

    return { tx, sessionsPut, summariesPut };
  }

  it("merges fields into the stored record, not a caller's snapshot", async () => {
    const stored = {
      id: "a",
      title: "A",
      windows: [{ id: 1, tabs: [] }],
    } as unknown as Session;

    const { tx, sessionsPut, summariesPut } = fakeDb(stored);

    const patched = await sessionStore.patchSession("a" as UUID, {
      title: "Renamed",
    });

    expect(tx).toHaveBeenCalledWith(["sessions", "summaries"], "readwrite");
    expect(patched).toEqual({ ...stored, title: "Renamed" });
    expect(sessionsPut).toHaveBeenCalledWith({ ...stored, title: "Renamed" });
    expect(summariesPut).toHaveBeenCalledWith({
      id: "a",
      title: "Renamed",
      windowsNumber: 1,
    });
  });

  it("writes nothing when the record was deleted", async () => {
    const { sessionsPut, summariesPut } = fakeDb(undefined);

    const patched = await sessionStore.patchSession("gone" as UUID, {
      tag: "Work",
    });

    expect(patched).toBeUndefined();
    expect(sessionsPut).not.toHaveBeenCalled();
    expect(summariesPut).not.toHaveBeenCalled();
  });
});

describe("revertSession", () => {
  const removed = {
    id: "a",
    title: "A",
    tag: "Work",
    windows: [{ id: 1, tabs: [] }],
  } as unknown as Session;

  const previous = {
    ...removed,
    windows: [...removed.windows, { id: 2, tabs: [] }],
  } as unknown as Session;

  function fakeDb(stored?: Session) {
    const sessionsPut = vi.fn(async () => {});
    const summariesPut = vi.fn(async () => {});

    fakeWriteStores(
      { get: vi.fn(async () => stored), put: sessionsPut },
      { put: summariesPut },
    );

    return { sessionsPut, summariesPut };
  }

  it("writes the earlier record while the stored one is untouched", async () => {
    const { sessionsPut, summariesPut } = fakeDb(structuredClone(removed));

    expect(await sessionStore.revertSession(removed, previous)).toBe(true);
    expect(sessionsPut).toHaveBeenCalledWith(previous);
    expect(summariesPut).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["was renamed", { ...removed, title: "Renamed" }],
    ["was retagged", { ...removed, tag: "Play" }],
    ["was deleted", undefined],
  ])("writes nothing when the session %s", async (_, stored) => {
    const { sessionsPut, summariesPut } = fakeDb(stored);

    expect(await sessionStore.revertSession(removed, previous)).toBe(false);
    expect(sessionsPut).not.toHaveBeenCalled();
    expect(summariesPut).not.toHaveBeenCalled();
  });
});

describe("records without windows", () => {
  function fakeDb(records: unknown[]) {
    const index = {
      count: async () => records.length,
      iterate: async function* () {
        for (const value of records) yield { value };
      },
    };

    setDb(vi.fn(() => ({ store: { index: () => index } })));
  }

  const good = { id: "good", title: "Good", windows: [{ id: 1, tabs: [] }] };
  const corrupt = { id: "corrupt", title: "Corrupt" };

  it("filterSessions matches tab URLs", async () => {
    const tabs = [{ title: "Pulls", url: "https://github.com/pulls" }];

    fakeDb([{ id: "url", title: "A", windows: [{ id: 1, tabs }] }, good]);

    const results = await sessionStore.filterSessions("GitHub.com");

    expect(results.map(({ id }) => id)).toEqual(["url"]);
  });

  it("are skipped by filterSessions", async () => {
    fakeDb([corrupt, good]);

    const results = await sessionStore.filterSessions("good");

    expect(results.map(({ id }) => id)).toEqual(["good"]);
  });
});

describe("pruneAutosaves", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function fakeDb(records: { id: string; tag?: string }[]) {
    const bound = vi.fn((lower: unknown, upper: unknown) => ({ lower, upper }));
    vi.stubGlobal("IDBKeyRange", { bound });

    const deletedSummaries: string[] = [];
    const deletedSessions: string[] = [];
    const iterate = vi.fn(async function* () {
      for (const value of records) {
        if (value.tag !== "Autosave") continue;

        yield { value, delete: async () => deletedSummaries.push(value.id) };
      }
    });
    const indexes = {
      tag: {
        count: async (tag: string) =>
          records.filter((record) => record.tag === tag).length,
      },
      tagDateSaved: { iterate },
    };
    const sessionsDelete = vi.fn(async (id: string) => {
      deletedSessions.push(id);
    });

    const tx = fakeWriteStores(
      { delete: sessionsDelete },
      { index: (name: keyof typeof indexes) => indexes[name] },
    );

    return { tx, bound, iterate, deletedSummaries, deletedSessions };
  }

  const auto = (id: string) => ({ id, tag: "Autosave" });

  it("deletes the oldest autosaves beyond the limit from both stores using tagDateSaved", async () => {
    const { tx, bound, iterate, deletedSummaries, deletedSessions } = fakeDb([
      auto("a"),
      { id: "mine", tag: "Work" },
      auto("b"),
      auto("c"),
    ]);

    expect(await sessionStore.pruneAutosaves(1, "c" as UUID)).toEqual([
      "a",
      "b",
    ]);
    expect(tx).toHaveBeenCalledWith(["sessions", "summaries"], "readwrite");
    expect(bound).toHaveBeenCalledWith(
      ["Autosave", -Infinity],
      ["Autosave", Infinity],
    );
    expect(iterate).toHaveBeenCalledWith({
      lower: ["Autosave", -Infinity],
      upper: ["Autosave", Infinity],
    });
    expect(deletedSummaries).toEqual(["a", "b"]);
    expect(deletedSessions).toEqual(["a", "b"]);
  });

  it("keeps the new autosave when the clock moved backwards", async () => {
    const { deletedSummaries, deletedSessions } = fakeDb([
      auto("new"),
      auto("old"),
    ]);

    expect(await sessionStore.pruneAutosaves(1, "new" as UUID)).toEqual([
      "old",
    ]);
    expect(deletedSummaries).toEqual(["old"]);
    expect(deletedSessions).toEqual(["old"]);
  });

  it("deletes nothing when another context already removed the old one", async () => {
    const { iterate, deletedSummaries, deletedSessions } = fakeDb([
      auto("new"),
    ]);

    expect(await sessionStore.pruneAutosaves(1, "new" as UUID)).toEqual([]);
    expect(iterate).not.toHaveBeenCalled();
    expect(deletedSummaries).toEqual([]);
    expect(deletedSessions).toEqual([]);
  });
});

describe("replaceTag", () => {
  it("retags every session found under the old name in both stores", async () => {
    const update = vi.fn(async () => {});
    const summariesPut = vi.fn(async () => {});
    const iterate = vi.fn(async function* () {
      yield { value: { id: "a", tag: "Old", windows: [{ id: 1 }] }, update };
    });

    const tx = fakeWriteStores(
      { index: () => ({ iterate }) },
      { put: summariesPut },
    );

    const renamed = await sessionStore.replaceTag("Old", "New");

    expect(tx).toHaveBeenCalledWith(["sessions", "summaries"], "readwrite");
    expect(iterate).toHaveBeenCalledWith("Old");
    expect(update).toHaveBeenCalledWith({
      id: "a",
      tag: "New",
      windows: [{ id: 1 }],
    });
    expect(summariesPut).toHaveBeenCalledWith({
      id: "a",
      tag: "New",
      windowsNumber: 1,
    });
    expect(renamed).toEqual([{ id: "a", tag: "New", windowsNumber: 1 }]);

    await sessionStore.replaceTag("Old");

    expect(update).toHaveBeenLastCalledWith({
      id: "a",
      tag: undefined,
      windows: [{ id: 1 }],
    });
    expect(summariesPut).toHaveBeenLastCalledWith({
      id: "a",
      tag: undefined,
      windowsNumber: 1,
    });
  });
});

describe("saveSessions", () => {
  it("adds only the ids that are not stored yet to both stores", async () => {
    const stored = new Set(["a"]);
    const sessionsAdd = vi.fn(async ({ id }: Session) => stored.add(id));
    const summariesAdd = vi.fn(async () => {});

    const tx = fakeWriteStores(
      {
        getKey: async (id: string) => (stored.has(id) ? id : undefined),
        add: sessionsAdd,
      },
      { add: summariesAdd },
    );

    const records = ["a", "b", "b"].map(
      (id) => ({ id, windows: [] }) as unknown as Session,
    );

    const added = await sessionStore.saveSessions(records);

    expect(tx).toHaveBeenCalledWith(["sessions", "summaries"], "readwrite");
    expect(added.map(({ id }) => id)).toEqual(["b"]);
    expect(sessionsAdd).toHaveBeenCalledTimes(1);
    expect(summariesAdd).toHaveBeenCalledTimes(1);
    expect(summariesAdd).toHaveBeenCalledWith({ id: "b", windowsNumber: 0 });
  });
});

describe("upgradeSessions", () => {
  function fakeUpgradeDb() {
    const stores = new Map<
      string,
      { createIndex: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn> }
    >();
    const createObjectStore = vi.fn((name: string) => {
      const store = { createIndex: vi.fn(), put: vi.fn() };
      stores.set(name, store);
      return store;
    });

    return { db: { createObjectStore }, createObjectStore, stores };
  }

  it("creates sessions and summaries stores with indexes on fresh install", async () => {
    const { db, createObjectStore, stores } = fakeUpgradeDb();
    const transaction = { objectStore: vi.fn() };

    await upgradeSessions(db, 0, 4, transaction);

    expect(createObjectStore).toHaveBeenCalledWith("sessions", {
      keyPath: "id",
    });
    expect(createObjectStore).toHaveBeenCalledWith("summaries", {
      keyPath: "id",
    });

    const sessionsStore = stores.get("sessions")!;
    expect(sessionsStore.createIndex).toHaveBeenCalledWith("title", "title", {
      unique: false,
    });
    expect(sessionsStore.createIndex).toHaveBeenCalledWith(
      "dateSaved",
      "dateSaved",
      { unique: false },
    );
    expect(sessionsStore.createIndex).toHaveBeenCalledWith("tag", "tag", {
      unique: false,
    });

    const summariesStore = stores.get("summaries")!;
    expect(summariesStore.createIndex).toHaveBeenCalledWith("title", "title", {
      unique: false,
    });
    expect(summariesStore.createIndex).toHaveBeenCalledWith(
      "dateSaved",
      "dateSaved",
      { unique: false },
    );
    expect(summariesStore.createIndex).toHaveBeenCalledWith("tag", "tag", {
      unique: false,
    });
    expect(summariesStore.createIndex).toHaveBeenCalledWith(
      "tagDateSaved",
      ["tag", "dateSaved"],
      { unique: false },
    );
    expect(transaction.objectStore).not.toHaveBeenCalled();
  });

  it("migrates v3 to v4 by populating summaries and skipping records without windows", async () => {
    const good = {
      id: "good",
      title: "Good",
      windows: [{ id: 1, tabs: [] }],
    } as unknown as Session;
    const corrupt = { id: "corrupt", title: "Corrupt" } as unknown as Session;

    const { db, stores } = fakeUpgradeDb();
    const sessionsStore = fakeCursor([good, corrupt]);
    const transaction = { objectStore: vi.fn(() => sessionsStore) };

    await upgradeSessions(db, 3, 4, transaction);

    const summariesStore = stores.get("summaries")!;
    expect(summariesStore.put).toHaveBeenCalledTimes(1);
    expect(summariesStore.put).toHaveBeenCalledWith({
      id: "good",
      title: "Good",
      windowsNumber: 1,
    });
  });

  it("migrates v2 to v4 without crashing on corrupt records lacking windows", async () => {
    const good = {
      id: "good",
      windows: [{ id: 1, tabs: [{ id: 1, url: "https://a.test" }] }],
    } as unknown as Session;
    const corrupt = { id: "corrupt" } as unknown as Session;

    const { db, stores } = fakeUpgradeDb();
    const sessionsStore = fakeCursor([corrupt, good]);
    const transaction = { objectStore: vi.fn(() => sessionsStore) };

    await upgradeSessions(db, 2, 4, transaction);

    expect(good.sites).toEqual([{ domain: "a.test", count: 1 }]);
    expect(sessionsStore.update).toHaveBeenCalledTimes(1);
    expect(sessionsStore.update).toHaveBeenCalledWith(good);

    const summariesStore = stores.get("summaries")!;
    expect(summariesStore.put).toHaveBeenCalledTimes(1);
    expect(summariesStore.put).toHaveBeenCalledWith({
      id: "good",
      sites: [{ domain: "a.test", count: 1 }],
      windowsNumber: 1,
    });
  });
});
