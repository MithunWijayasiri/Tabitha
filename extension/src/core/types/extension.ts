import type { UUID } from "crypto";
import type { BrowserWindow } from "@/core/types";

export interface SiteCount {
  domain: string;
  count: number;
}

export interface SessionSummary {
  title: string;
  tabsNumber: number;
  windowsNumber: number;
  dateSaved: number | undefined;
  dateModified: number | undefined;
  id: UUID | "current";
  tag?: string;
  /* Top domains only, counted once at save time: a list row never holds windows. */
  sites?: SiteCount[];
}

export interface Session extends SessionSummary {
  windows: BrowserWindow[];
}

export interface FilterOptions {
  query: string;
  sortMethod: SortMethod;
  tagsFilter: "__all__" | (string & NonNullable<unknown>);
}

export type Page = "popup" | "options" | "discarded";

export type Icon =
  | "default"
  | "copy"
  | "check"
  | "save"
  | "rename"
  | "delete"
  | "open"
  | "close"
  | "incognito"
  | "window"
  | "tab"
  | "global"
  | "extension"
  | "history"
  | "expand"
  | "collapse"
  | "tag"
  | "search"
  | "settings"
  | "sort"
  | "sun"
  | "moon";

export interface UiNotificationAction {
  label: string;
  run: () => void | Promise<void>;
}

export interface UiNotification {
  type: "info" | "success" | "warning" | "error";
  msg: string;
  /* Cause behind msg. Shown next to it and logged - never the only thing that matters. */
  detail?: string;
  duration?: number;
  action?: UiNotificationAction;
}

export type URLFilterList = string[] | ["<all_urls>"] | undefined;

export type SortMethod = "newest" | "oldest" | "az" | "za" | "mostTabs";

export type Theme = "system" | "light" | "dark";

export interface TagStyle {
  name?: string;
  bgColor: string;
  textColor: string;
}

export interface Settings {
  popupView: boolean;
  theme: Theme;
  /** Optional `#rrggbb` override for the UI accent; empty string uses the built-in default. */
  accentColor: string;
  selectionId: "current" | UUID;
  discarded: boolean;
  urlFilterList: URLFilterList;
  /* The popup or full view lists and saves only its own window; background saves ignore it. */
  currentWindowOnly: boolean;
  autoSave: boolean;
  /* Keep one autosave; autoSaveMaxSessions applies only when off. */
  autoSaveReplace: boolean;
  autoSaveMaxSessions: number;
  autoSaveTimer: number;
  tags: Record<string, TagStyle>;
  doNotAskForTitle: boolean;
  excludePinned: boolean;
  exportCompressed: boolean;
  sortMethod: SortMethod;
  tagsFilter: "__all__" | (string & NonNullable<unknown>);
  updated: boolean;
  /* Last manual save of the current session. Persisted so the duplicate guard
     survives the popup closing, and shared so every context agrees. */
  lastSaved: { id?: SessionSummary["id"]; signature: string };
  /* Signature of the newest autosave, kept apart from lastSaved so a background
     snapshot never disables the Save button. */
  lastAutoSaved: string;
}
