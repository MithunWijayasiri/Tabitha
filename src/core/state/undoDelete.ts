import type { Session } from "@/core/types";

/**
 * Holds the most recently deleted hydrated session until the next mutation or restore.
 */
export function createDeletedSessionUndo() {
  let cached: Session | undefined;

  return {
    remember(session: Session) {
      cached = session;
    },

    clear() {
      cached = undefined;
    },

    peek() {
      return cached;
    },

    async restore(save: (session: Session) => Promise<unknown>) {
      if (!cached) return undefined;

      const snapshot = cached;
      cached = undefined;

      await save(snapshot);

      return snapshot;
    },
  };
}
