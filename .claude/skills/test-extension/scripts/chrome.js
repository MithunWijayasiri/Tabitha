// Raw CDP, not Playwright: Playwright emulates focus, so every page there reports hasFocus().
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { chromium } from "@playwright/test";
import { ROOT, sleep, until, cleanup, centerOf, savePng } from "./lib.js";

const REPLY_TIMEOUT_MS = 15_000;
const LEFT = 2;
const RIGHT = 8;
const VIRTUAL_KEYS = {
  Control: 17,
  Shift: 16,
  Alt: 18,
  Enter: 13,
  Escape: 27,
  Tab: 9,
  Delete: 46,
  ArrowUp: 38,
  ArrowDown: 40,
};

const base64 = (text) => Buffer.from(text).toString("base64");

const virtualKey = (key) => {
  if (VIRTUAL_KEYS[key]) return VIRTUAL_KEYS[key];
  if (!/^[a-z0-9]$/i.test(key)) throw new Error(`unknown key: ${key}`);
  return key.toUpperCase().charCodeAt(0);
};

/** Settles with the first of promises, or rejects when none settles in time. */
const bounded = (label, ...promises) =>
  Promise.race([
    ...promises,
    new Promise((_, reject) => {
      setTimeout(
        () => reject(new Error(`timeout: ${label}`)),
        REPLY_TIMEOUT_MS,
      ).unref();
    }),
  ]);

function startOsInput() {
  // Ends when Node exits, which closes its stdin.
  const ps = spawn("powershell", [
    "-NoProfile",
    "-STA",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    path.join(import.meta.dirname, "os-input.ps1"),
  ]);
  const closed = new Promise((_, reject) => {
    ps.once("error", reject);
    ps.stdin.once("error", reject);
    ps.once("close", () => reject(new Error("OS input process exited")));
  });
  closed.catch(() => {});
  // A timed-out command keeps its slot, so its late reply cannot answer the next one.
  const waiting = [];
  readline
    .createInterface({ input: ps.stdout })
    .on("line", (line) => waiting.shift()?.(line));
  ps.stderr.pipe(process.stderr);
  return async (command) => {
    const reply = await bounded(
      `OS input ${command.split(" ")[0]}`,
      new Promise((resolve) => {
        waiting.push(resolve);
        ps.stdin.write(`${command}\n`);
      }),
      closed,
    );
    if (reply.startsWith("ERR "))
      throw new Error(`OS input: ${reply.slice(4)}`);
  };
}

async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error(`cannot connect: ${target.url}`));
  });
  const closed = new Promise((_, reject) => {
    ws.onclose = () => reject(new Error(`connection closed: ${target.url}`));
  });
  closed.catch(() => {});
  const waiting = new Map();
  let id = 0;
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    waiting.get(message.id)?.(message);
  };
  const send = async (method, params = {}) => {
    const { result, error } = await bounded(
      method,
      new Promise((resolve) => {
        waiting.set(++id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      }),
      closed,
    );
    if (error) throw new Error(`${method}: ${error.message}`);
    return result;
  };
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      // Parenthesized like in Firefox, so `{ a: 1 }` is an object, not a block.
      expression: `(${expression})`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) {
      const { exception, text } = exceptionDetails;
      throw new Error(exception?.description ?? exception?.value ?? text);
    }
    return result.value;
  };
  return { send, evaluate };
}

export default async function launchChrome(shots) {
  const osInput = startOsInput();
  const dist = path.join(ROOT, "dist", "chrome");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "tabitha-chrome-"));
  const chrome = spawn(
    chromium.executablePath(),
    [
      `--user-data-dir=${profile}`,
      "--remote-debugging-port=0",
      `--disable-extensions-except=${dist}`,
      `--load-extension=${dist}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--force-device-scale-factor=1",
      "--window-position=40,20",
      "--window-size=1300,850",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  // A failed spawn emits only 'error', never 'exit'.
  const exited = new Promise((resolve, reject) => {
    chrome.once("exit", resolve);
    chrome.once("error", reject);
  });

  const close = async () => {
    chrome.kill();
    await exited.catch(() => {});
    await cleanup("profile was not deleted", () =>
      fs.rmSync(profile, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      }),
    );
  };

  try {
    const portFile = path.join(profile, "DevToolsActivePort");
    const port = await Promise.race([
      until(
        () => fs.readFileSync(portFile, "utf8").split("\n")[0],
        "Chrome start",
      ),
      exited.then(() => {
        throw new Error("Chrome exited during start");
      }),
    ]);
    const targets = async () =>
      (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const findTarget = (match, label) =>
      until(async () => (await targets()).find(match), label);

    const worker = await connect(
      await findTarget(
        (t) =>
          t.type === "service_worker" &&
          t.url.endsWith("/src/background/background.js"),
        "extension",
      ),
    );
    // The worker is listed before its extension APIs exist.
    const base = await until(
      () => worker.evaluate("chrome.runtime.getURL('')"),
      "extension APIs",
    );

    const view = ({ send, evaluate }, inFront) => {
      let origin;
      // inFront: the popup, which activating a tab would close, and the first tab before it has focus.
      const show = async () => {
        if (inFront) return;
        await send("Page.bringToFront");
        // A window opened later, e.g. by a restore, starts behind the first one.
        await osInput("top");
      };
      // A mouse event carries screen and viewport coordinates, which gives the view's exact position.
      const locate = async () => {
        const at = await evaluate(`addEventListener('mousemove', (e) => {
          window.__origin = { x: e.screenX - e.clientX, y: e.screenY - e.clientY };
        }, { capture: true, once: true }),
        { x: screenX + outerWidth / 2, y: screenY + outerHeight / 2 }`);
        let step = 0;
        return until(async () => {
          await osInput(
            `move ${Math.round(at.x) + (step++ % 5)} ${Math.round(at.y)}`,
          );
          await sleep(50);
          return evaluate("window.__origin");
        }, "view position");
      };
      const click = async (element, mouseButton) => {
        await show();
        const point = await until(
          () => evaluate(centerOf(element)),
          `visible: ${element}`,
        );
        origin ??= await locate();
        await osInput(
          `click ${Math.round(origin.x + point.x)} ${Math.round(origin.y + point.y)} ${mouseButton}`,
        );
        await sleep(300);
      };
      return {
        evaluate,
        click: (element) => click(element, LEFT),
        contextMenu: async (element, item) => {
          await click(element, RIGHT);
          // Two items, so Chromium groups them under a submenu named after the extension.
          await osInput(`menu ${base64("Tabitha")} ${base64(item)}`);
          await sleep(500);
        },
        screenshot: async (name) => {
          await show();
          const { data } = await send("Page.captureScreenshot");
          savePng(shots, name, data);
        },
      };
    };

    const loaded = async (tab) => {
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

    const first = await connect(
      await findTarget(
        (t) => t.type === "page" && t.url === "about:blank",
        "first tab",
      ),
    );
    await osInput(`attach ${chrome.pid}`);
    // A real click gives the window the OS focus that key presses and openPopup() need.
    await view(first, true).click("document.documentElement");

    return {
      openTab: async (url) => {
        const before = new Set((await targets()).map((t) => t.id));
        // Unlike a tab opened over CDP, this one gets keyboard focus, not the address bar.
        const address = url.startsWith("http") ? url : base + url;
        await worker.evaluate(
          `chrome.tabs.create({ url: ${JSON.stringify(address)} }).then(() => true)`,
        );
        const target = await findTarget(
          (t) => t.type === "page" && !before.has(t.id),
          `open ${url}`,
        );
        return loaded(view(await connect(target), false));
      },
      tab: async (urlPart) => {
        const target = await findTarget(
          (t) => t.type === "page" && t.url.includes(urlPart),
          `tab ${urlPart}`,
        );
        return loaded(view(await connect(target), false));
      },
      openPopup: async () => {
        // It opens on the focused window, which must not be behind another.
        await osInput("top");
        await worker.evaluate("chrome.action.openPopup()");
        const target = await findTarget(
          (t) => t.url === `${base}src/popup/index.html`,
          "popup",
        );
        const popup = view(await connect(target), true);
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
      press: async (...keys) => {
        await osInput(`keys ${keys.map(virtualKey)}`);
        await sleep(300);
      },
      type: async (text) => {
        await osInput(`type ${base64(text)}`);
        await sleep(300);
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
