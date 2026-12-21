import type { Session, Settings } from "@/core/types";

export interface DeletedSession {
  session: Session;
  /** The `lastSaved` guard the delete cleared, if the session was the last manual save. */
  lastSaved?: Settings["lastSaved"];
}

/**
 * Holds the most recently deleted hydrated session until the next mutation or restore.
 */
export function createDeletedSessionUndo() {
  let cached: DeletedSession | undefined;

  return {
    remember(session: Session, lastSaved?: Settings["lastSaved"]) {
      cached = { session, lastSaved };
    },

    clear() {
      cached = undefined;
    },

    peek() {
      return cached;
    },

    async restore(save: (session: Session) => Promise<unknown>) {
      if (!cached) return undefined;

      const deleted = cached;
      cached = undefined;

      await save(deleted.session);

      return deleted;
    },
  };
}
