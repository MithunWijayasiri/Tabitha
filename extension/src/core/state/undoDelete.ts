import type { Session, Settings } from "@/core/types";

export interface DeletedSession {
  session: Session;
  /** The `lastSaved` guard the delete cleared, if the session was the last manual save. */
  lastSaved?: Settings["lastSaved"];
}

/**
 * Holds the hydrated session as it was before the last delete, or tab or window
 * removal, until the next mutation or restore.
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

      // Cleared only once the save lands: a failed write must stay retryable.
      await save(deleted.session);

      cached = undefined;

      return deleted;
    },
  };
}
