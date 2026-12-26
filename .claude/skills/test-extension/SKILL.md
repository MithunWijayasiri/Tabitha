---
name: test-extension
description: Use when verifying, reproducing or screenshotting Tabitha UI behavior in real browsers, or a user asks to try the extension. Handles throwaway Chromium and Firefox scenario runs. Not for unit tests → `npm test`, regression suites → `npm run test:e2e`.
---

# Test extension in real browsers

One scenario file runs in both browsers. Windows only.

| Browser | How it runs |
|---|---|
| Chromium (`chrome`) | Playwright's Chromium, visible window, temp profile, OS-level mouse and keyboard. Raw CDP, so focus is real. |
| Firefox | Installed Firefox, headless, temp profile. Does not touch the desktop. |

## Run

1. Build what is being tested; the runner does not build, and `npm run dev` output does not work:

   ```bash
   (cd extension && npm run build && npm run build:ff)
   ```

2. Tell the user before a `chrome` run: a window opens on top and takes mouse and keyboard for up to a minute; they should not type or click meanwhile.
3. Write the scenario as `.mjs` in the scratchpad or temp dir, not the repo. Start from `scripts/scenarios/save-session.js`.
4. Run from repo root:

   ```bash
   node .claude/skills/test-extension/scripts/run.js chrome <scenario.mjs>
   node .claude/skills/test-extension/scripts/run.js firefox <scenario.mjs>
   ```

   Exit 0 + `PASS` → passed. `FAIL: <reason>` → exit 1. Prints the screenshot dir.
5. Look at the screenshots. Report per browser what they and the log show, not only pass/fail.

Reproducing a bug → run the scenario on the unfixed build first; it must fail there, otherwise it proves nothing about the fix.

## Scenario

```js
export default async (s) => {
  await s.openTab(s.url("Alpha"));
  const popup = await s.openPopup();
  await popup.click(s.button("Save"));
  await popup.screenshot("saved");
};
```

| Member | Use |
|---|---|
| `s.openPopup()` | Toolbar popup → view |
| `s.openTab(url)` | New tab → view. `s.url(name)` = local page titled `name`; `src/popup/index.html?tab=true` = full view; `src/options/index.html#<general\|appearance\|backup\|keyboard-shortcuts\|about>` |
| `s.tab(urlPart)` | View of a tab already open, e.g. one the extension opened |
| `view.evaluate(js)` | Evaluate an expression, return JSON-able value |
| `view.click(js)` | Real click on the element the expression returns; waits until it is rendered |
| `view.screenshot(name)` | `<name>.png` in the screenshot dir |
| `view.contextMenu(js, item)` | Tab views only. Right-click the element, pick `Save session` or `Save window` |
| `s.press(...keys)` | Several keys = chord. `Control`, `Shift`, `Alt`, `Enter`, `Escape`, `Tab`, `Delete`, `ArrowUp`, `ArrowDown`, a letter or digit |
| `s.type(text)` | Type into the focused field |
| `s.button(name)` | Expression for the first button containing that text or aria-label |
| `s.until(fn, label)`, `s.sleep(ms)`, `s.log(label, value)`, `s.browserName` | |

## Gotchas

- Browser starts with one blank tab; saved sessions include it.
- Popup closes when focus leaves it: finish with it before using a tab view.
- `Escape` on a dialog inside the popup closes the whole popup.
- `press`/`type` go to whatever has focus. A new tab or popup has it; after switching to another tab view, `click` in it first.
- Firefox popup `evaluate`: only `window`, `document` and JS built-ins are in scope (`window.getComputedStyle(el)`, no `innerWidth` or `chrome`).
- A click lands on whatever covers the element's center. A session row's hover actions cover its title → click `li .facts`.
- Row buttons show only while their row is hovered or has focus, not because it is selected → click that row's `.facts` first. `s.button('Delete session')` is the first row's; another row → `document.querySelectorAll('li')[1].querySelector('[aria-label="Delete session"]')`.
- Lazy restore: a tab loads once activated. Firefox `s.tab()` activates every tab it searches; a Firefox tab-view call, or Chromium `click`/`screenshot`, activates its own tab. To check lazy tabs, open an extension page with `s.openTab` before the restore and `evaluate` `chrome.tabs.query({})` there: lazy = `discarded` (Firefox), url containing `src/discarded/` (Chromium).
- Session titles are timestamps to the minute → tell saves apart by count or position.
- A second popup Save of unchanged tabs is disabled; `Save window` is not.

## Failures

- `test Chrome window lost focus` / `click target is not the test Chrome window` → user is on the PC. Rerun once; again → tell the user and wait.
- `is not built`, `timeout: extension` → build missing or broken. Build, rerun.
- `spawn … ENOENT` (Chromium) → Playwright's Chromium is not installed: `npx playwright install chromium` from `extension/`.
- `popup is not open` (Firefox), `connection closed: …/popup/index.html` (Chromium) → the popup closed; reopen with `s.openPopup()`.
- `call without await` → the scenario is missing an `await`.
- Do not kill a run: it leaves the browser and its temp profile behind. Launch and scenario are each cut off after 60 s, then cleanup runs.
