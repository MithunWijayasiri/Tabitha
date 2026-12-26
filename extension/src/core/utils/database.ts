import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPTransaction,
  type StoreNames,
} from "idb";
import type { UUID } from "crypto";
import type { Session, SessionSummary } from "@/core/types";
import { log } from "@/core/utils/log";
import { countSites } from "@/core/utils/sessionSites";
import { matchesTabQuery } from "@/core/utils/sessionsFilters";

export function toSummary({ windows, ...summary }: Session): SessionSummary {
  return { ...summary, windowsNumber: windows.length };
}

interface DB extends DBSchema {
  sessions: {
    value: Session;
    key: UUID;
    indexes: { title: string; dateSaved: number; tag: string };
  };
  summaries: {
    value: SessionSummary;
    key: UUID;
    indexes: {
      title: string;
      dateSaved: number;
      tag: string;
      tagDateSaved: [string, number];
    };
  };
}

class SessionStore {
  private static instance: SessionStore;
  private version = 4;
  private dbPromise?: Promise<IDBPDatabase<DB>>;

  constructor() {
    if (!SessionStore.instance) SessionStore.instance = this;

    return SessionStore.instance;
  }

  private get db() {
    this.dbPromise ??= openDB<DB>("tabitha", this.version, {
      upgrade: this.upgradeSessions,
    })
      .then((db) => {
        db.onerror = (event) => log.error("db error:", event);
        db.onabort = (event) => log.error("db transaction aborted:", event);

        return db;
      })
      .catch((error) => {
        log.error("failed to open db:", error);

        this.dbPromise = undefined;

        throw error;
      });

    return this.dbPromise;
  }

  async iterateSessions(
    index: keyof DB["sessions"]["indexes"] = "dateSaved",
    callback: (sessions: SessionSummary[]) => unknown,
  ) {
    const db = await this.db;
    const tx = db.transaction(["sessions", "summaries"], "readonly");

    const [totalCount, summaries] = await Promise.all([
      tx.objectStore("sessions").count(),
      tx.objectStore("summaries").index(index).getAll(),
    ]);

    callback(summaries);

    return totalCount;
  }

  async hydrate(summary: SessionSummary) {
    const db = await this.db;
    const session = await db.get("sessions", summary.id as UUID);

    if (!session) throw new Error(`Session ${summary.id} not found`);

    return session;
  }

  async filterSessions(query: string) {
    const needle = query.toLowerCase();

    const results: SessionSummary[] = [];

    const db = await this.db;
    const tx = db.transaction("sessions").store.index("dateSaved");

    for await (const cursor of tx.iterate()) {
      const session = cursor.value;

      if (!session.windows) continue;

      const matches =
        session?.title?.toLowerCase().includes(needle) ||
        session.windows.some((window) =>
          window.tabs?.some((tab) => matchesTabQuery(tab, needle)),
        );

      if (matches) results.push(toSummary(session));
    }

    return results;
  }

  async saveSession(session: Session) {
    const db = await this.db;
    const tx = db.transaction(["sessions", "summaries"], "readwrite");

    await Promise.all([
      tx.objectStore("sessions").add(session),
      tx.objectStore("summaries").add(toSummary(session)),
      tx.done,
    ]);

    return session.id as UUID;
  }

  /** Adds the sessions whose id is not stored yet, in one transaction; returns those added. */
  async saveSessions(sessions: Session[]) {
    const db = await this.db;
    const tx = db.transaction(["sessions", "summaries"], "readwrite");
    const sessionsStore = tx.objectStore("sessions");
    const summariesStore = tx.objectStore("summaries");
    const added: Session[] = [];

    for (const session of sessions) {
      if (await sessionsStore.getKey(session.id as UUID)) continue;

      await sessionsStore.add(session);
      await summariesStore.add(toSummary(session));

      added.push(session);
    }

    await tx.done;

    return added;
  }

  async updateSession(session: Session) {
    const db = await this.db;
    const tx = db.transaction(["sessions", "summaries"], "readwrite");

    await Promise.all([
      tx.objectStore("sessions").put(session),
      tx.objectStore("summaries").put(toSummary(session)),
      tx.done,
    ]);
  }

  /**
   * Writes `previous` back only while the stored record is still `expected`, checked in
   * the same transaction; `false` when it was changed or deleted since.
   */
  async revertSession(expected: Session, previous: Session) {
    const db = await this.db;
    const tx = db.transaction(["sessions", "summaries"], "readwrite");
    const sessionsStore = tx.objectStore("sessions");
    const stored = await sessionsStore.get(previous.id as UUID);

    // The whole record: a tag rename leaves dateModified alone.
    if (JSON.stringify(stored) !== JSON.stringify(expected)) return false;

    await Promise.all([
      sessionsStore.put(previous),
      tx.objectStore("summaries").put(toSummary(previous)),
      tx.done,
    ]);

    return true;
  }

  /** Merges `fields` into the stored record in one transaction; `undefined` when it no longer exists. */
  async patchSession(id: UUID, fields: Partial<Session>) {
    const db = await this.db;
    const tx = db.transaction(["sessions", "summaries"], "readwrite");
    const sessionsStore = tx.objectStore("sessions");
    const stored = await sessionsStore.get(id);

    if (!stored) return undefined;

    const patched = { ...stored, ...fields };

    await Promise.all([
      sessionsStore.put(patched),
      tx.objectStore("summaries").put(toSummary(patched)),
      tx.done,
    ]);

    return patched;
  }

  /** Retags every session carrying `from` in one transaction, untagging when `to` is omitted; returns their summaries. */
  async replaceTag(from: string, to?: string) {
    const db = await this.db;
    const tx = db.transaction(["sessions", "summaries"], "readwrite");
    const sessionsStore = tx.objectStore("sessions");
    const summariesStore = tx.objectStore("summaries");
    const renamed: SessionSummary[] = [];

    // One record at a time: windows of every tagged session must not be resident together.
    for await (const cursor of sessionsStore.index("tag").iterate(from)) {
      const session = { ...cursor.value, tag: to };
      const summary = toSummary(session);

      await cursor.update(session);
      await summariesStore.put(summary);

      renamed.push(summary);
    }

    await tx.done;

    return renamed;
  }

  async deleteSession(session: SessionSummary) {
    const db = await this.db;
    const tx = db.transaction(["sessions", "summaries"], "readwrite");

    await Promise.all([
      tx.objectStore("sessions").delete(session.id as UUID),
      tx.objectStore("summaries").delete(session.id as UUID),
      tx.done,
    ]);
  }

  /** Every stored record, including those `iterateSessions` skips. */
  async count() {
    const db = await this.db;

    return db.count("sessions");
  }

  /** Deletes the oldest autosaves beyond `limit`, never `keepId`; resolves to the deleted ids. */
  async pruneAutosaves(limit: number, keepId: Session["id"]): Promise<UUID[]> {
    const db = await this.db;
    // Counted in the deleting transaction: another context may delete one in between.
    const tx = db.transaction(["sessions", "summaries"], "readwrite");
    const sessionsStore = tx.objectStore("sessions");
    const summariesStore = tx.objectStore("summaries");

    let excess = (await summariesStore.index("tag").count("Autosave")) - limit;

    if (excess <= 0) return [];

    const deleted: UUID[] = [];
    const range = IDBKeyRange.bound(
      ["Autosave", -Infinity],
      ["Autosave", Infinity],
    );

    // Reads summaries only so windows are never deserialized during pruning.
    for await (const cursor of summariesStore
      .index("tagDateSaved")
      .iterate(range)) {
      const { id } = cursor.value;

      // By id, not date: a clock moved backwards dates the new save before the old one.
      if (id === keepId) continue;

      await cursor.delete();
      await sessionsStore.delete(id as UUID);
      deleted.push(id as UUID);

      excess--;
      if (excess <= 0) break;
    }

    await tx.done;

    return deleted;
  }

  async deleteSessions() {
    const db = await this.db;
    const tx = db.transaction(["sessions", "summaries"], "readwrite");

    await Promise.all([
      tx.objectStore("sessions").clear(),
      tx.objectStore("summaries").clear(),
      tx.done,
    ]);
  }
  async upgradeSessions(
    db: IDBPDatabase<DB>,
    oldVersion: number,
    newVersion: number,
    transaction: IDBPTransaction<
      DB,
      ArrayLike<StoreNames<DB>>,
      "versionchange"
    >,
  ) {
    if (oldVersion < 1) {
      const sessionsStore = db.createObjectStore("sessions", {
        keyPath: "id",
      });

      sessionsStore.createIndex("title", "title", { unique: false });
      sessionsStore.createIndex("dateSaved", "dateSaved", { unique: false });
      sessionsStore.createIndex("tag", "tag", { unique: false });
    }

    // v1 stored the session tag under `tags`; rename to `tag`
    if (oldVersion === 1) {
      const sessionsStore = transaction.objectStore("sessions");

      sessionsStore.deleteIndex("tags");

      for (
        let cursor = await sessionsStore.openCursor();
        cursor;
        cursor = await cursor.continue()
      ) {
        const session = cursor.value as Session & { tags?: string };

        session.tag = session.tags;

        delete session.tags;

        cursor.update(session);
      }

      sessionsStore.createIndex("tag", "tag", { unique: false });
    }

    // Records older than v3 predate the stored domain breakdown.
    if (oldVersion > 0 && oldVersion < 3) {
      const sessionsStore = transaction.objectStore("sessions");

      for (
        let cursor = await sessionsStore.openCursor();
        cursor;
        cursor = await cursor.continue()
      ) {
        const session = cursor.value;

        if (!Array.isArray(session.windows)) continue;

        session.sites = countSites(session.windows);

        cursor.update(session);
      }
    }

    if (oldVersion < 4) {
      const summariesStore = db.createObjectStore("summaries", {
        keyPath: "id",
      });

      summariesStore.createIndex("title", "title", { unique: false });
      summariesStore.createIndex("dateSaved", "dateSaved", { unique: false });
      summariesStore.createIndex("tag", "tag", { unique: false });
      summariesStore.createIndex("tagDateSaved", ["tag", "dateSaved"], {
        unique: false,
      });

      if (oldVersion > 0) {
        const sessionsStore = transaction.objectStore("sessions");

        for (
          let cursor = await sessionsStore.openCursor();
          cursor;
          cursor = await cursor.continue()
        ) {
          const session = cursor.value;

          // Skip corrupt records so count() - summaries.length still reports them.
          if (!session.windows) continue;

          summariesStore.put(toSummary(session));
        }
      }
    }
  }
}

export const sessionStore = new SessionStore();
