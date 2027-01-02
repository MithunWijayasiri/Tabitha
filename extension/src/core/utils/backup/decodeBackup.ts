import type { Session, Settings } from "@/core/types";

export const BACKUP_VERSION = 2;

interface Backup {
  sessions: Session[];
  tags: Settings["tags"];
}

// a record without `windows` persists and then breaks every later read
function isSession(value: unknown): value is Session {
  if (typeof value !== "object" || value === null) return false;

  const { id, title, windows } = value as Partial<Session>;

  return (
    typeof id === "string" &&
    typeof title === "string" &&
    Array.isArray(windows)
  );
}

function isTags(value: unknown): value is Settings["tags"] {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((hue) => typeof hue === "number")
  );
}

export function decodeBackup(text: string): Backup | null {
  let file: { tabitha?: unknown; sessions?: unknown; tags?: unknown } | null;

  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }

  if (
    file?.tabitha !== BACKUP_VERSION ||
    !Array.isArray(file.sessions) ||
    !file.sessions.every(isSession) ||
    !isTags(file.tags)
  )
    return null;

  return { sessions: file.sessions, tags: file.tags };
}
