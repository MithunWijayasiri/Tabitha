import type { BrowserWindow, Session, Settings } from "@/core/types";
import { countSites } from "@/core/utils/sessionSites";

export const BACKUP_VERSION = 2;

interface Backup {
  sessions: Session[];
  tags: Settings["tags"];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOptionalText = (value: unknown) =>
  value === undefined || typeof value === "string";

const isTab = (value: unknown) =>
  isObject(value) &&
  typeof value.url === "string" &&
  value.url !== "" &&
  isOptionalText(value.title) &&
  isOptionalText(value.favIconUrl);

const isWindow = (value: unknown) =>
  isObject(value) &&
  Array.isArray(value.tabs) &&
  value.tabs.length > 0 &&
  value.tabs.every(isTab);

const isSession = (value: unknown): value is Session =>
  isObject(value) &&
  typeof value.id === "string" &&
  // Reserved for the live session.
  value.id !== "current" &&
  typeof value.title === "string" &&
  isOptionalText(value.tag) &&
  // The list reads sessions by this index: one without it is stored but never shown.
  Number.isFinite(value.dateSaved) &&
  Array.isArray(value.windows) &&
  value.windows.length > 0 &&
  value.windows.every(isWindow);

const isTags = (value: unknown): value is Settings["tags"] =>
  isObject(value) && Object.values(value).every(Number.isFinite);

// Counted again, so the list cannot disagree with the tabs.
function withCounts(session: Session): Session {
  const { windows } = session;
  const countTabs = (total: number, { tabs }: BrowserWindow) =>
    total + tabs!.length;

  return {
    ...session,
    windowsNumber: windows.length,
    tabsNumber: windows.reduce(countTabs, 0),
    sites: countSites(windows),
  };
}

/** `null` unless every session and tag in the file can be used. */
export function decodeBackup(text: string): Backup | null {
  let file: unknown;

  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }

  if (
    !isObject(file) ||
    file.tabitha !== BACKUP_VERSION ||
    !Array.isArray(file.sessions) ||
    !file.sessions.every(isSession) ||
    !isTags(file.tags)
  )
    return null;

  return { sessions: file.sessions.map(withCounts), tags: file.tags };
}
