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
}

class SessionStore {
  private static instance: SessionStore;
  private version = 3;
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
    maxBatch?: number | IDBKeyRange,
    direction?: IDBCursorDirection,
  ) {
    const sessions: SessionSummary[] = [];

    const db = await this.db;
    const tx = db.transaction("sessions").store.index(index);

    const totalCount = await tx.count();
    let currentCount = 0;
    let seen = 0;

    maxBatch ??= totalCount;

    // An empty store is a result too: a reload after "delete all" must clear the list.
    if (!totalCount) callback(sessions);

    for await (const cursor of tx.iterate(undefined, direction)) {
      // A corrupt record without windows must not take the whole list down.
      if (cursor.value.windows) sessions.push(toSummary(cursor.value));
      else log.error("skipped corrupt session:", cursor.value.id);

      currentCount++;
      seen++;

      if (currentCount === maxBatch || seen === totalCount) {
        currentCount = 0;
        callback(sessions);
      }
    }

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

    return db.add("sessions", session);
  }

  /** Adds the sessions whose id is not stored yet, in one transaction; returns those added. */
  async saveSessions(sessions: Session[]) {
    const db = await this.db;
    const tx = db.transaction("sessions", "readwrite");
    const added: Session[] = [];

    for (const session of sessions) {
      if (await tx.store.getKey(session.id as UUID)) continue;

      await tx.store.add(session);

      added.push(session);
    }

    await tx.done;

    return added;
  }

  async updateSession(session: Session) {
    const db = await this.db;

    return db.put("sessions", session);
  }

  /** Merges `fields` into the stored record in one transaction; `undefined` when it no longer exists. */
  async patchSession(id: UUID, fields: Partial<Session>) {
    const db = await this.db;
    const tx = db.transaction("sessions", "readwrite");
    const stored = await tx.store.get(id);

    if (!stored) return undefined;

    const patched = { ...stored, ...fields };

    await Promise.all([tx.store.put(patched), tx.done]);

    return patched;
  }

  /** Retags every session carrying `from` in one transaction, untagging when `to` is omitted; returns their summaries. */
  async replaceTag(from: string, to?: string) {
    const db = await this.db;
    const tx = db.transaction("sessions", "readwrite");
    const renamed: SessionSummary[] = [];

    // One record at a time: windows of every tagged session must not be resident together.
    for await (const cursor of tx.store.index("tag").iterate(from)) {
      const session = { ...cursor.value, tag: to };

      await cursor.update(session);

      renamed.push(toSummary(session));
    }

    await tx.done;

    return renamed;
  }

  async deleteSession(session: SessionSummary) {
    const db = await this.db;

    return db.delete("sessions", session.id as UUID);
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
    const tx = db.transaction("sessions", "readwrite");

    let excess = (await tx.store.index("tag").count("Autosave")) - limit;

    if (excess <= 0) return [];

    const deleted: UUID[] = [];

    for await (const cursor of tx.store.index("dateSaved").iterate()) {
      const { id, tag } = cursor.value;

      // By id, not date: a clock moved backwards dates the new save before the old one.
      if (tag !== "Autosave" || id === keepId) continue;

      await cursor.delete();
      deleted.push(id as UUID);

      excess--;
      if (excess <= 0) break;
    }

    await tx.done;

    return deleted;
  }

  async deleteSessions() {
    const db = await this.db;

    return db.clear("sessions");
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

        session.sites = countSites(session.windows);

        cursor.update(session);
      }
    }
  }
}

export const sessionStore = new SessionStore();
