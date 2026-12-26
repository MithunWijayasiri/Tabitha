import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import {
  EXTENSION,
  require,
  sleep,
  until,
  bounded,
  cleanup,
  centerOf,
  savePng,
} from "./lib.js";

const { Builder, Key, Origin } = require("selenium-webdriver");
const firefox = require("selenium-webdriver/firefox.js");

const ADDON_ID = "tabitha@mithunwijayasiri.dev";
const WIDGET_ID = "tabitha_mithunwijayasiri_dev-browser-action";
// Pinned, so extension pages have a known address.
const UUID = "11111111-2222-4333-8444-555555555555";
const BASE = `moz-extension://${UUID}/`;
const POPUP = `document.querySelector('browser.webextension-popup-browser')`;
const QUIT_TIMEOUT_MS = 15_000;
const KEYS = {
  Control: Key.CONTROL,
  Shift: Key.SHIFT,
  Alt: Key.ALT,
  Enter: Key.ENTER,
  Escape: Key.ESCAPE,
  Tab: Key.TAB,
  Delete: Key.DELETE,
  ArrowUp: Key.ARROW_UP,
  ArrowDown: Key.ARROW_DOWN,
};

const webdriverKey = (key) => {
  if (KEYS[key]) return KEYS[key];
  if (!/^[a-z0-9]$/i.test(key)) throw new Error(`unknown key: ${key}`);
  return key.toLowerCase();
};

export default async function launchFirefox(shots, onClose) {
  // Owned here: Ctrl+C also kills geckodriver, which then cannot remove a profile of its own.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "tabitha-firefox-"));
  // Headless keeps its own focus and input, apart from the desktop.
  const options = new firefox.Options().addArguments(
    "-headless",
    "-profile",
    profile,
  );
  options.setPreference(
    "extensions.webextensions.uuids",
    JSON.stringify({ [ADDON_ID]: UUID }),
  );
  let driver;

  const inUi = async (run) => {
    await driver.setContext(firefox.Context.CHROME);
    try {
      return await run();
    } finally {
      await driver.setContext(firefox.Context.CONTENT);
    }
  };
  const ui = (script, ...args) =>
    inUi(() => driver.executeScript(script, ...args));

  const clickAt = async (x, y) => {
    await driver
      .actions()
      .move({ x: Math.round(x), y: Math.round(y), origin: Origin.VIEWPORT })
      .click()
      .perform();
    await sleep(300);
  };

  const popup = {
    evaluate: async (expression) => {
      // Throws on a syntax error; the frame script would never reply to one.
      new vm.Script(`(async () => (${expression}))`);
      const reply = await inUi(() =>
        driver.executeAsyncScript(
          `const [expression, done] = arguments;
           const browser = ${POPUP};
           if (!browser) return done({ error: 'popup is not open' });
           const channel = 'tabitha-' + Math.random();
           const onMessage = ({ data }) => {
             browser.messageManager.removeMessageListener(channel, onMessage);
             done(data);
           };
           browser.messageManager.addMessageListener(channel, onMessage);
           browser.messageManager.loadFrameScript('data:,' + encodeURIComponent(
             '(async (window, document) => (' + expression + '))(content, content.document)' +
             '.then((value) => ({ value }), (e) => ({ error: String(e) }))' +
             '.then((reply) => sendAsyncMessage(' + JSON.stringify(channel) + ', reply));'
           ), false);`,
          expression,
        ),
      );
      if ("error" in reply) throw new Error(reply.error);
      return reply.value;
    },
    click: async (element) => {
      const point = await until(
        () => popup.evaluate(centerOf(element)),
        `visible: ${element}`,
      );
      const origin = await ui(
        `const r = ${POPUP}.getBoundingClientRect(); return { x: r.x, y: r.y };`,
      );
      await inUi(() => clickAt(origin.x + point.x, origin.y + point.y));
    },
    // WebDriver screenshots leave panels out, so the popup is drawn from its own frame.
    screenshot: async (name) => {
      const url = await inUi(() =>
        driver.executeAsyncScript(
          `const done = arguments[0];
           ${POPUP}.browsingContext.currentWindowGlobal
             .drawSnapshot(undefined, 1, 'white')
             .then((bitmap) => {
               const canvas = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
               canvas.width = bitmap.width;
               canvas.height = bitmap.height;
               canvas.getContext('2d').drawImage(bitmap, 0, 0);
               done(canvas.toDataURL());
             });`,
        ),
      );
      savePng(shots, name, url.split(",")[1]);
    },
  };

  const tabView = (handle) => {
    const show = () => driver.switchTo().window(handle);
    const evaluate = async (expression) => {
      await show();
      return driver.executeScript(`return (${expression});`);
    };
    return {
      evaluate,
      click: async (element) => {
        const point = await until(
          () => evaluate(centerOf(element)),
          `visible: ${element}`,
        );
        await clickAt(point.x, point.y);
      },
      contextMenu: async (element, item) => {
        await driver
          .actions()
          .contextClick(await evaluate(element))
          .perform();
        const menu = `document.getElementById('contentAreaContextMenu')`;
        await until(
          () => ui(`return ${menu}.state === 'open'`),
          "context menu",
        );
        await ui(
          `const item = [...${menu}.querySelectorAll('menuitem')].find((i) => i.label === arguments[0]);
           item.closest('menu').openMenu(true);
           ${menu}.activateItem(item);`,
          item,
        );
        await sleep(500);
      },
      screenshot: async (name) => {
        await show();
        savePng(shots, name, await driver.takeScreenshot());
      },
    };
  };

  const loaded = async (handle) => {
    const tab = tabView(handle);
    await until(
      () =>
        tab.evaluate(
          `location.href !== 'about:blank' && document.readyState === 'complete'`,
        ),
      "tab load",
    );
    await sleep(500);
    return tab;
  };

  const keyboard = async (build) => {
    const perform = () => build(driver.actions()).perform();
    // Keys go to the current tab, unless the popup is open: then through the browser window.
    const open = await ui(`return ${POPUP}?.closest('panel').state === 'open'`);
    await (open ? inUi(perform) : perform());
    await sleep(300);
  };

  const close = async () => {
    await cleanup("Firefox did not quit", () =>
      bounded("quit", QUIT_TIMEOUT_MS, driver?.quit()),
    );
    // After a hung launch or quit it still runs, and would outlive geckodriver.
    spawnSync("powershell", [
      "-NoProfile",
      "-Command",
      `Get-CimInstance Win32_Process -Filter "Name='firefox.exe' AND CommandLine LIKE '%${path.basename(profile)}%'" | Invoke-CimMethod -MethodName Terminate`,
    ]);
    await cleanup("profile was not deleted", () =>
      fs.rmSync(profile, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      }),
    );
  };
  onClose(close);

  driver = await new Builder()
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    // Browser UI access: the popup and context menu are not WebDriver windows.
    .setFirefoxService(
      new firefox.ServiceBuilder().addArguments("--allow-system-access"),
    )
    .build();
  await driver
    .manage()
    .window()
    .setRect({ x: 0, y: 0, width: 1300, height: 850 });
  await driver.installAddon(path.join(EXTENSION, "dist", "firefox"), true);

  return {
    openTab: async (url) => {
      await driver.switchTo().newWindow("tab");
      const handle = await driver.getWindowHandle();
      // WebDriver refuses to navigate to an extension page, the browser UI does not.
      await ui(
        `gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0]), {
           triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
         });`,
        url.startsWith("http") ? url : BASE + url,
      );
      return loaded(handle);
    },
    tab: async (urlPart) => {
      const handle = await until(async () => {
        for (const candidate of await driver.getAllWindowHandles()) {
          await driver.switchTo().window(candidate);
          if ((await driver.getCurrentUrl()).includes(urlPart))
            return candidate;
        }
      }, `tab ${urlPart}`);
      return loaded(handle);
    },
    openPopup: async () => {
      await ui(
        `CustomizableUI.addWidgetToArea(arguments[0], 'nav-bar');
         document.getElementById(arguments[0]).querySelector('.unified-extensions-item-action-button').click();`,
        WIDGET_ID,
      );
      await until(
        () => ui(`return ${POPUP}?.getBoundingClientRect().height > 200`),
        "popup",
      );
      // Without this, keys reach the browser window and close the popup.
      await ui(`${POPUP}.focus()`);
      await until(
        () =>
          popup.evaluate(
            "document.readyState === 'complete' && document.hasFocus()",
          ),
        "popup focus",
      );
      await sleep(500);
      return popup;
    },
    press: (...keys) =>
      keyboard((actions) => {
        const codes = keys.map(webdriverKey);
        for (const code of codes) actions.keyDown(code);
        for (const code of codes.reverse()) actions.keyUp(code);
        return actions;
      }),
    type: (text) => keyboard((actions) => actions.sendKeys(text)),
  };
}
