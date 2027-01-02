# Tabitha

Guide to what the code does not show. Look up stack, scripts and structure in the code.

- npm workspaces at root (`extension/`, `sites/`): `lint` and `format` run at root; `extension/` builds the browser extension (Chromium + Firefox), `sites/` builds the landing page.
- Paths here and in `.claude/rules/` are relative to `extension/`, except `.claude/`, `.github/`, `docs/`, `sites/` and rule `paths:` globs (from repo root).
- `.claude/rules/` load by path. Change contradicts or extends a rule or this file → update it in the same change. Add only what the code cannot show.

## Checks

- Before push: `npm run check` + the affected test cases only. Never run entire suites locally (`npm test`, `test:coverage`, `test:e2e*`) — CI runs them, plus `lint` and both builds.
  - Never run E2E tests that export or import backup files (`.tab`, `.tab.json`) locally: Sophos blocks the files and the user has to click allow each time. Leave them to CI: `tests/chrome/backup.spec.ts`, and any test in another spec using `exportButton`, `fileInput` or `Import sessions` → filter with `-g`.
  - Unit (run from `extension/`): `npx vitest run <file>`
  - E2E (run from `extension/`): `npm run build && npx playwright test --project=chromium <spec> -g "<name>"`; Firefox: `build:ff` + `--project=firefox`. Specs run whatever is in `dist/` → rebuild first.
- UI or browser behavior change → cover it in both E2E suites, including refusal/no-op cases, and check it with the `test-extension` skill before reporting done. Chromium passing proves nothing about Firefox.
- Never leave a gap you can close, such as "not tested in Firefox". Cannot verify something → ask the user to do it and say what to check.
- `test.fail()` in a spec = known product bug in the assertion after it. Fixing the bug → delete that line.
- New file neither E2E suite reads → list it in the `changes` job in `.github/workflows/ci.yml`, else PRs touching it run both suites.
- Task done → delete leftover temp-dir folders from `test-extension` runs (`tabitha-shots-*`; `tabitha-chrome-*` / `tabitha-firefox-*` from an interrupted run).

## Code

- Components stay in legacy Svelte-4 style (`export let`, `$:`), except `Notification.svelte` (runes).
- Mutate stores through their API (`settings.changeSetting`, `sessions.selection.update`) → legacy reactivity fires. A direct write (`$settings.x = …`, `bind:x={$settings.y}`) compiles, then crashes at runtime.
- `browser.*` everywhere; `chrome.*` only for Chromium-only APIs behind `!isFirefox`.
- API newer than Firefox `strict_min_version` (`tools/buildManifest.ts`) → bump it.
- No remote or eval'd code (`eval`, `new Function`, remote `<script>`) — both stores reject it.
- New shortcut → `keymap.ts` + a `keyed()` row in `commands.ts`. `Commands.svelte` is the only window keydown listener — never add another.
- Dense `!` assertions are deliberate (`noUncheckedIndexedAccess`) — don't clean them up.

## Landing page

- Read `docs/DESIGN.md` before design changes.
- Pre-release promoted by hand → run the `Pages` workflow manually: promoting does not redeploy, and download links are read at build time.
