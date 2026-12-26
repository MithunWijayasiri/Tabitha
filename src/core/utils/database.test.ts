import { describe, expect, it, vi } from "vitest";
import type { UUID } from "crypto";
import type { Session } from "@/core/types";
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

describe("patchSession", () => {
  function fakeDb(stored?: Session) {
    const put = vi.fn(async () => {});
    const store = { get: vi.fn(async () => stored), put };

    (sessionStore as unknown as { dbPromise: unknown }).dbPromise =
      Promise.resolve({
        transaction: () => ({ store, done: Promise.resolve() }),
      });

    return put;
  }

  it("merges fields into the stored record, not a caller's snapshot", async () => {
    const stored = {
      id: "a",
      title: "A",
      windows: [{ id: 1, tabs: [] }],
    } as unknown as Session;

    const put = fakeDb(stored);

    const patched = await sessionStore.patchSession("a" as UUID, {
      title: "Renamed",
    });

    expect(patched).toEqual({ ...stored, title: "Renamed" });
    expect(put).toHaveBeenCalledWith({ ...stored, title: "Renamed" });
  });

  it("writes nothing when the record was deleted", async () => {
    const put = fakeDb(undefined);

    const patched = await sessionStore.patchSession("gone" as UUID, {
      tag: "Work",
    });

    expect(patched).toBeUndefined();
    expect(put).not.toHaveBeenCalled();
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

    (sessionStore as unknown as { dbPromise: unknown }).dbPromise =
      Promise.resolve({
        transaction: () => ({ store: { index: () => index } }),
      });
  }

  const good = { id: "good", title: "Good", windows: [{ id: 1, tabs: [] }] };
  const corrupt = { id: "corrupt", title: "Corrupt" };

  it.each([
    ["first", [corrupt, good]],
    ["last", [good, corrupt]],
  ])("are skipped by iterateSessions when %s", async (_, records) => {
    fakeDb(records);

    const callback = vi.fn();

    await sessionStore.iterateSessions("dateSaved", callback, 50);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback.mock.calls[0]![0]).toEqual([
      expect.objectContaining({ id: "good", windowsNumber: 1 }),
    ]);
  });

  it("publishes an empty list for an empty store", async () => {
    fakeDb([]);

    const callback = vi.fn();

    await sessionStore.iterateSessions("dateSaved", callback, 50);

    expect(callback).toHaveBeenCalledExactlyOnceWith([]);
  });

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
  function fakeDb(records: { id: string; tag?: string }[]) {
    const deleted: string[] = [];
    const indexes = {
      tag: {
        count: async (tag: string) =>
          records.filter((record) => record.tag === tag).length,
      },
      dateSaved: {
        iterate: async function* () {
          for (const value of records)
            yield { value, delete: async () => deleted.push(value.id) };
        },
      },
    };

    (sessionStore as unknown as { dbPromise: unknown }).dbPromise =
      Promise.resolve({
        transaction: () => ({
          store: { index: (name: keyof typeof indexes) => indexes[name] },
          done: Promise.resolve(),
        }),
      });

    return deleted;
  }

  const auto = (id: string) => ({ id, tag: "Autosave" });

  it("deletes the oldest autosaves beyond the limit only", async () => {
    const deleted = fakeDb([
      auto("a"),
      { id: "mine", tag: "Work" },
      auto("b"),
      auto("c"),
    ]);

    expect(await sessionStore.pruneAutosaves(1, "c" as UUID)).toEqual([
      "a",
      "b",
    ]);
    expect(deleted).toEqual(["a", "b"]);
  });

  it("keeps the new autosave when the clock moved backwards", async () => {
    const deleted = fakeDb([auto("new"), auto("old")]);

    expect(await sessionStore.pruneAutosaves(1, "new" as UUID)).toEqual([
      "old",
    ]);

    expect(deleted).toEqual(["old"]);
  });

  it("deletes nothing when another context already removed the old one", async () => {
    const deleted = fakeDb([auto("new")]);

    expect(await sessionStore.pruneAutosaves(1, "new" as UUID)).toEqual([]);
    expect(deleted).toEqual([]);
  });
});

describe("replaceTag", () => {
  it("retags every session found under the old name", async () => {
    const update = vi.fn(async () => {});
    const iterate = vi.fn(async function* () {
      yield { value: { id: "a", tag: "Old", windows: [{ id: 1 }] }, update };
    });

    (sessionStore as unknown as { dbPromise: unknown }).dbPromise =
      Promise.resolve({
        transaction: () => ({
          store: { index: () => ({ iterate }) },
          done: Promise.resolve(),
        }),
      });

    const renamed = await sessionStore.replaceTag("Old", "New");

    expect(iterate).toHaveBeenCalledWith("Old");
    expect(update).toHaveBeenCalledWith({
      id: "a",
      tag: "New",
      windows: [{ id: 1 }],
    });
    expect(renamed).toEqual([{ id: "a", tag: "New", windowsNumber: 1 }]);

    await sessionStore.replaceTag("Old");

    expect(update).toHaveBeenLastCalledWith({
      id: "a",
      tag: undefined,
      windows: [{ id: 1 }],
    });
  });
});

describe("saveSessions", () => {
  it("adds only the ids that are not stored yet", async () => {
    const stored = new Set(["a"]);
    const add = vi.fn(async ({ id }: Session) => stored.add(id));

    (sessionStore as unknown as { dbPromise: unknown }).dbPromise =
      Promise.resolve({
        transaction: () => ({
          store: {
            getKey: async (id: string) => (stored.has(id) ? id : undefined),
            add,
          },
          done: Promise.resolve(),
        }),
      });

    const records = ["a", "b", "b"].map((id) => ({ id }) as unknown as Session);

    const added = await sessionStore.saveSessions(records);

    expect(added.map(({ id }) => id)).toEqual(["b"]);
    expect(add).toHaveBeenCalledTimes(1);
  });
});

describe("upgradeSessions", () => {
  it("backfills sites for records saved before v3", async () => {
    const session = {
      windows: [{ id: 1, tabs: [{ id: 1, url: "https://a.test" }] }],
    } as unknown as Session;

    const store = fakeCursor([session]);
    const transaction = { objectStore: vi.fn(() => store) };

    await upgradeSessions({}, 2, 3, transaction);

    expect(session.sites).toEqual([{ domain: "a.test", count: 1 }]);
    expect(store.update).toHaveBeenCalledWith(session);
  });
});
