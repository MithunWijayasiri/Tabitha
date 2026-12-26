# Project

Tabitha — browser extension for saving, managing and restoring sessions, windows and tabs.

Stack: Svelte 5 + TypeScript + Vite 8 + UnoCSS + `idb` (IndexedDB) + `webextension-polyfill`. npm.

Extension lives in `extension/`, landing page in `sites/`. Run commands from `extension/`. Paths here and in `.claude/rules/` are relative to `extension/`, except `.claude/`, `.github/`, `docs/`, `sites/` and `.gitattributes` (repo root) and rule `paths:` globs (from repo root).

- Firefox ID `tabitha@mithunwijayasiri.dev` (`tools/constants.ts`) — never change it; AMO identifies the add-on by it for updates.
- Components are legacy Svelte-4 style except `Notification.svelte` (runes). Mutate store state through the store API (`sessions.selection.update`) so legacy reactivity fires. A direct write (`$settings.x = …`, `bind:x={$settings.y}`) compiles to `store.set`, which curated stores lack → runtime crash; `eslint.config.js` bans it by store name — add new curated stores and aliases there.

## Commands

```bash
npm run dev          # Chromium dev + vite server
npm run build        # Chromium production -> dist/chrome/
npm run build:ff     # Firefox production -> dist/firefox/
npm run check        # svelte-check (only type gate)
npm run lint         # prettier --check (whole repo) && eslint (extension/ + .claude/)
npm test             # vitest run
npm run test:coverage # vitest run + coverage of src/**/*.ts -> coverage/lcov.info
npm run test:e2e     # build + E2E, both browsers (test:e2e:chrome / test:e2e:firefox for one)
npm run format       # prettier --write (whole repo)
```

- Before push: `check` + the affected test cases only. Never run entire suites locally (`npm test`, `test:coverage`, `test:e2e*`) — CI runs them, plus `lint` and both builds.
  - Unit: `npx vitest run <file>`
  - E2E: `npm run build && npx playwright test --project=chromium <spec> -g "<name>"`; Firefox: `build:ff` + `--project=firefox`.
- Unit tests: `vitest`, pure TS only, `*.test.ts` next to the module.
- E2E: `tests/chrome/` (Playwright), `tests/firefox/` (Selenium under the Playwright runner — Playwright cannot load extensions in Firefox). Both run the production builds; `HEADED=1` shows the browser.
- UI or browser behavior change → cover it in both suites, including refusal/no-op cases, and check it with the `test-extension` skill before reporting done. Chromium passing proves nothing about Firefox.
- Verify in both browsers yourself before reporting done; never leave a gap you can close, such as "not tested in Firefox". Cannot verify something → ask the user to do it and say what to check.
- Task done → delete leftover temp-dir folders from `test-extension` runs (`tabitha-shots-*`; `tabitha-chrome-*` / `tabitha-firefox-*` from an interrupted run).
- `test.fail()` in a spec = known product bug in the assertion after it. Fixing the bug → delete that line.
- `npx playwright install chromium` once + after every `@playwright/test` version change (incl. Dependabot bumps); `npm install` does not download it.
- CI E2E jobs on PRs run by changed path (`changes` job in `.github/workflows/ci.yml`): unlisted paths run both. New file neither suite reads → list it there.
- Load unpacked from `dist/chrome/` (Chromium) or `dist/firefox/` (Firefox). Dev output is not standalone — 404s without the vite server.
- `.gitattributes` forces LF; without it `core.autocrlf` checks out CRLF and `lint` fails locally on every file.

## Build

Landing page: `sites/`, a separate Astro project with its own `package.json` and lockfile (design rules `docs/DESIGN.md`; `npm run dev` / `npm run build` from `sites/`). `check` and ESLint skip it; its `build` type-checks. Deployed by `.github/workflows/pages.yml` on push to `main` touching `sites/**`, `keymap.ts` or `public/icons/**` (the page renders both) or the workflow (other pushes don't redeploy), after each `Release` workflow run (download links are read from the latest non-pre-release at build time), or via manual `workflow_dispatch` (needed after promoting a pre-release by hand).

Read `docs/BUILD.md` before touching `tools/`, either vite config, or the manifest. Branding lives in `tools/constants.ts`, not the UI.

Manifest and store review:

- Permissions only from `extension.permissions(firefox)` in `tools/constants.ts`. Least privilege; non-core feature → `optional_permissions` + runtime request.
- New permission with a new install warning → Chromium disables the extension on update until re-approved. Treat as breaking release.
- No remote or eval'd code (`eval`, `new Function`, remote `<script>`) — both stores reject it. Loosened CSP is dev-only (`buildManifest.ts`).
- Firefox `strict_min_version` `140.0` — bump when using a newer API/key.
- AMO: `npm ci` + `npm run build:ff` from clean checkout must reproduce shipped files. Deps only from npm via `package-lock.json`. Minify, never obfuscate.

## Architecture

Contexts, each with its own copy of the store singletons:

- **background** (`src/background/background.ts`) — autosave alarm, context menus, message router (`openWindow` / `openTab` / `restoreSession` / `restoreIntoWindow` / `scheduleAutoSave`).
- **popup** (`src/popup/`) — browser action panel.
- **full view** — same `src/popup/index.html` opened as a tab with `?tab=true`; `isPopup` (`src/core/constants/popup.ts`) is the only discriminator.
- **options** (`src/options/`) — hash router: `Tab.svelte` reads `location.href.split("#")[1]`, default `general`. New page → a `<Tab>` + a branch in `options.svelte`.
- **discarded** (`src/discarded/`) — lazy-restore stub: shows real `url`/`title`/`icon` from query params, redirects on `visibilitychange`.

### Background

Chromium: MV3 service worker. Firefox: non-persistent event page. Both killed when idle, restarted per event.

- Register every listener synchronously at top level of `background.ts` — one added after `await` misses the waking event.
- No module-global state that must outlive one event; persist it.
- Timers that survive idle → `browser.alarms`, never `setTimeout`/`setInterval`. No keep-alive hacks.
- No DOM — Firefox has one, Chromium doesn't, so DOM code passes on Firefox and crashes Chromium. `compress.ts` returns `undefined` on Chromium; call sites must optional-chain.
- `browser.*` everywhere; `chrome.*` only for Chromium-only APIs behind `!isFirefox`.
- One-time setup and update migrations → `onInstalled`; it doesn't fire on worker restart.

### State

Two persistence layers — do not conflate:

- **Settings** → `browser.storage.local`, keys prefixed `tabitha.`, only via `src/core/utils/storage.ts`. Shape `Settings` (`src/core/types/extension.ts`).
- **Sessions** → IndexedDB via `SessionStore` (`src/core/utils/database.ts`).

Invariants (detail in `.claude/rules/session-state.md`):

- List items are `SessionSummary` — no `windows`. Only `sessions.selection` and `currentSession` hold a hydrated `Session`, via `sessionStore.hydrate`.
- Every `sessions` mutation goes through the one FIFO write queue.
- `get(currentSession)` can be `undefined` — guard every read.

### Cross-context sync

Both channels required:

1. `storage.onChanged` → `settings.onStorageChange` (settings only; not `selectionId`).
2. Delta messages via `sendMessage` (`src/core/utils/messages.ts`): `sessionSaved`, `sessionUpdated`, `sessionsDeleted`, `selectionChanged`, `sessionsReload`. Only mutation messages (not `selectionChanged`) drop a pending delete undo in open views, so never broadcast a mutation without a change. `sessions.start()` starts the list load and live tab listeners lazily (the Options page doesn't load them).

### Commands

Every key, palette entry and session-row action is one row of `src/core/commands.ts`: `{ id?, title, hint?, palette, run }`.

- Keys live only in `src/core/constants/keymap.ts`. Keyed rows (`keyed()`) derive `title` + `hint` from the binding — never hand-write a hint.
- `provideCommandPorts(partial)` registers a context's affordances; ports are optional (options page has no list/search → commands degrade, not throw).
- `runCommand(id)` → keyed commands only, throws on unbound id. Palette calls `command.run()` directly.
- `Commands.svelte` is the only window keydown listener, one per context — never add another. Drops `ev.repeat` so a held key doesn't queue repeated session writes.

### Backup

Own formats only, decoded in `src/core/utils/backup/decodeSsf.ts`: `.tab` (magic `TBTH1` + lz-string) and `.tab.json` (`{ tabitha: 1, sessions }`). Backups live on users' disks forever → format change bumps the version and keeps decoding every older one.

### Path aliases

Declared twice, keep in sync: `tsconfig.json` `paths` and `vite.config.ts` `resolve.alias`. `@` → `src`, `@constants`, `@utils`, `@styles` → `src/core/{constants,utils,styles}`.

## TypeScript

`strict` + `noUncheckedIndexedAccess` → dense `!` assertions are deliberate.

## Rules

`.claude/rules/` load by path. Change contradicts or extends a rule or this file → update it in the same change.
