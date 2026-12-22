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

describe("replaceTag", () => {
  it("retags every session found under the old name", async () => {
    const getAll = vi.fn(async () => [{ id: "a", tag: "Old" }]);
    const put = vi.fn(async () => {});

    (sessionStore as unknown as { dbPromise: unknown }).dbPromise =
      Promise.resolve({
        transaction: () => ({
          store: { index: () => ({ getAll }), put },
          done: Promise.resolve(),
        }),
      });

    const renamed = await sessionStore.replaceTag("Old", "New");

    expect(getAll).toHaveBeenCalledWith("Old");
    expect(put).toHaveBeenCalledWith({ id: "a", tag: "New" });
    expect(renamed).toEqual([{ id: "a", tag: "New" }]);

    await sessionStore.replaceTag("Old");

    expect(put).toHaveBeenLastCalledWith({ id: "a", tag: undefined });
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
