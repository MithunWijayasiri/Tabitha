import browser from "webextension-polyfill";
import type { BrowserWindow, Session, BrowserTab } from "@/core/types";
import { isFirefox } from "@/core/constants/shared";
import { log } from "@/core/utils/log";
import { decodeFavIcon } from "@/core/utils/decodeFavIcon";
import { encodeDiscardedUrl } from "@/core/utils/discardedUrl";
import {
  partitionRestorableWindows,
  type RestoreIntoWindowResult,
} from "./restoreIntoWindow";

declare const chrome: {
  system: {
    display: {
      getInfo: () => Promise<
        Array<{ bounds: { width: number; height: number } }>
      >;
    };
  };
};

export async function openInNewWindow(
  window: BrowserWindow,
  discarded?: boolean,
) {
  if (!window.tabs?.length) return false;

  if (!isFirefox && window.state === "normal") {
    /**
     * @see https://source.chromium.org/chromium/chromium/src/+/d51682b36adc22496f45a8111358a8bb30914534
     */

    let screenWidth = 800;
    let screenHeight = 600;

    try {
      ({ width: screenWidth, height: screenHeight } = (
        await chrome.system.display.getInfo()
      )[0]?.bounds ?? {
        width: 800,
        height: 600,
      });
    } catch (error) {
      log.error("failed to get display info:", error);
    }

    window.top = window.top ?? 0;
    window.left = window.left ?? 0;
    window.height = window.height ?? screenHeight;
    window.width = window.width ?? screenWidth;

    if (window.height > screenHeight * 2) window.height = screenHeight;

    if (window.width > screenWidth * 2) window.width = screenWidth;

    if (window.top + window.height < screenHeight / 2) window.top = 0;

    if (window.top + window.height > screenHeight)
      window.top -= window.top + window.height - screenHeight;

    if (window.left + window.width < screenWidth / 2) window.left = 0;

    if (window.left + window.width > screenWidth)
      window.left -= window.left + window.width - screenWidth;
  }

  const created = await browser.windows.create({
    incognito: window.incognito,
    ...(window.state !== "normal"
      ? { state: window.state }
      : {
          top: window.top,
          left: window.left,
          height: window.height,
          width: window.width,
        }),
  });

  const windowId = created.id;

  // windows.create always opens a New Tab page when no url is given.
  const placeholderId = created.tabs?.[0]?.id;

  let restored = false;

  // Awaited in sequence so the restored tabs keep their saved order.
  for (const tab of window.tabs) {
    if (await createTab(tab, windowId, discarded)) restored = true;
  }

  if (placeholderId === undefined) return restored;

  // With no tab restored this closes the window: a blank one is of no use.
  try {
    await browser.tabs.remove(placeholderId);
  } catch (error) {
    log.error("failed to remove the placeholder tab:", error);
  }

  return restored;
}

/** Undoes closing the one tab in `window`, which is gone too if that was its last. */
export async function reopenTab(window: BrowserWindow, index: number) {
  // Inactive: a tab switch closes the toolbar popup.
  const tab = { ...window.tabs![0]!, active: false };

  const open = await browser.windows.get(window.id!).catch(() => undefined);

  if (!open) return openInNewWindow({ ...window, tabs: [tab] });

  return Boolean(await createTab(tab, window.id, false, index));
}

export async function openSession(session: Session, discarded?: boolean) {
  for (const window of session.windows) {
    openInNewWindow(window, discarded);
  }
}

export async function restoreSessionIntoWindow(
  session: Session,
  windowId: number,
  discarded?: boolean,
): Promise<RestoreIntoWindowResult> {
  let targetIncognito: boolean;

  try {
    const target = await browser.windows.get(windowId);
    targetIncognito = Boolean(target.incognito);
  } catch (error) {
    log.error("failed to read target window:", error);
    return { openedTabs: 0, skippedWindows: 0, skippedTabs: 0 };
  }

  const { tabs, skippedWindows, skippedTabs } = partitionRestorableWindows(
    session.windows,
    targetIncognito,
  );

  let openedTabs = 0;

  // Awaited in sequence so appended tabs keep their saved order without stealing focus.
  for (const tab of tabs) {
    if (await createTab({ ...tab, active: false }, windowId, discarded))
      openedTabs++;
  }

  return { openedTabs, skippedWindows, skippedTabs };
}

export async function createTab(
  tab: BrowserTab,
  windowId?: number,
  discarded?: boolean,
  index?: number,
) {
  const {
    url,
    title,
    favIconUrl,
    active,
    pinned,
    cookieStoreId,
    isInReaderMode,
    mutedInfo,
    incognito,
  } = tab;

  if (!url) return;

  const lazyUrl =
    !isFirefox && !active && discarded
      ? encodeDiscardedUrl({
          url,
          title,
          icon: favIconUrl && decodeFavIcon(favIconUrl),
        })
      : url;

  try {
    return await browser?.tabs?.create({
      url: lazyUrl,
      active,
      windowId: windowId ?? tab.windowId,
      index,
      pinned,
      ...(isFirefox && {
        // Firefox rejects a pinned tab created discarded.
        ...(!active && !pinned && discarded && { title, discarded: true }),
        openInReaderMode: isInReaderMode,
        muted: mutedInfo?.muted,
        ...(!incognito && { cookieStoreId }),
      }),
    });
  } catch (error) {
    log.error("createTab failed:", url, error);
  }
}
