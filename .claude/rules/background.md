---
paths:
  - "extension/src/background/**"
  - "extension/src/core/utils/*.ts"
---

# Background context

Applies to `src/background/` and every util it imports. Chromium: MV3 service worker. Firefox: non-persistent event page. Both killed when idle, restarted per event.

- Register every listener synchronously at top level of `background.ts` — one added after `await` misses the waking event.
- No module-global state that must outlive one event; persist it.
- Timers that survive idle → `browser.alarms`, never `setTimeout`/`setInterval`. No keep-alive hacks.
- No DOM — Firefox has one, Chromium doesn't, so DOM code passes on Firefox and crashes Chromium.
- One-time setup and update migrations → `onInstalled`; it doesn't fire on worker restart.
