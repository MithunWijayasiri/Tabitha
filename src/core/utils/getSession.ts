import type {
  Session,
  BrowserTab,
  QueryInfo,
  CompressOptions,
} from "@/core/types";
import browser from "webextension-polyfill";
import { compress as compressLZ } from "lz-string";
import { baseUrl, compressOptions, tabAttr } from "@/core/constants/shared";
import { compress } from "@utils/compress";
import { decodeDiscardedUrl, isDiscardedUrl } from "@/core/utils/discardedUrl";

export async function getTabs(
  queryInfo: QueryInfo = {},
  options?: CompressOptions,
): Promise<BrowserTab[]> {
  const tabs: BrowserTab[] = [];

  for (const tab of await browser.tabs.query(queryInfo)) {
    // Nothing to restore without an address.
    if (!tab.url) continue;

    // Decoded first: a lazy-restore stub is an extension page standing in for a real tab.
    if (isDiscardedUrl(tab.url))
      tab.url = decodeDiscardedUrl(tab.url)?.url ?? tab.url;

    if (tab.url.startsWith(baseUrl)) continue;

    tabs.push(tab);

    if (tab.favIconUrl) {
      if (compress)
        tab.favIconUrl = await compress.icon(tab.favIconUrl, options);

      tab.favIconUrl = compressLZ(tab.favIconUrl);
    }

    for (const prop in tab) {
      if (!tabAttr.includes(prop)) delete tab[prop as keyof BrowserTab];
    }
  }

  return tabs;
}

/** `currentWindowOnly` reads the window hosting the calling page; background has none. */
export async function getSession(
  queryInfo?: QueryInfo,
  currentWindowOnly = false,
) {
  const session: Session = {
    title: "Current Session",
    windows: [],
    windowsNumber: 0,
    id: "current",
    dateSaved: undefined,
    dateModified: undefined,
    tabsNumber: 0,
  };

  queryInfo ??= {};

  const windows = currentWindowOnly
    ? [await browser.windows.getCurrent()]
    : await browser.windows.getAll();

  for (const window of windows) {
    window.tabs = await getTabs(
      { ...queryInfo, windowId: window.id },
      compressOptions,
    );

    if (!window.tabs.length) continue;

    session.windows.push(window);
    session.tabsNumber += window.tabs.length;
  }

  session.windowsNumber = session.windows.length;

  return session;
}
