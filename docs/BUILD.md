# Build

Read before touching `tools/`, either vite config, or the manifest. Paths are relative to `extension/`.

## Pipeline

Two outputs into `dist/chrome/` (Chromium) or `dist/firefox/` (Firefox), run in parallel via `npm-run-all2` (`run-p`):

| Step               | Config                            | Produces                                                                   |
| ------------------ | --------------------------------- | -------------------------------------------------------------------------- |
| `build-web`        | `vite.config.ts`                  | `popup` / `options` / `discarded` HTML + Svelte bundles + `manifest.json` |
| `build-background` | `tools/vite.config.background.ts` | `src/background/background.js`, **IIFE**, single entry                     |

`tools/manifestPlugin.ts` attaches only to `build-web`; writes the manifest at `buildStart` from `tools/buildManifest.ts`. The only manifest writer.

- `emptyOutDir: false` in both configs — they write the target dir concurrently. Never enable it.
- Prod manifest write uses flag `'wx'` → fails if `<outDir>/manifest.json` exists. Every script prefixes its target clean (`clean:chrome` / `clean:ff`). Dev overwrites.
- Background stays IIFE — MV3 service worker output is bundled flat, not ESM-chunked.
- `minify: 'terser'` in both configs. Vite 8's default oxc minifier DCEs svelte's lazy `init_operations` → black popup, `TypeError: Cannot read properties of undefined (reading 'call')`. Upstream unfixed; never revert to `'oxc'`.
- `compilerOptions.compatibility.componentApi: 4` in `svelte.config.js` — without it `new App({ target })` bypasses `mount()`, so `init_operations` never runs → same black popup. Never remove while anything mounts with `new`.

## Build-time constants

`__EXT_NAME__` / `__EXT_VER__` / `__EXT_MODE__`: Vite `define` globals from `tools/constants.ts` + `process.env.npm_package_version`, re-exported as `EXT_NAME` / `EXT_VER` / `EXT_MODE` from `src/core/constants/shared.ts`. `__EXT_MODE__` = `'ALPHA'` when major `< 1`, `'DEV'` in dev, else `null`.

Branding (`name`, `description`, `permissions`, `firefoxId`) lives in `tools/constants.ts` — feeds manifest and UI.

## Browser targeting

`TARGET=firefox` diverges at three levels:

- `tools/constants.ts` `isFirefox` — **build-time**: permission swap (`cookies` vs `system.display` + `favicon`, via `extension.permissions(firefox)`), Gecko `browser_specific_settings`.
- `src/core/constants/shared.ts` `isFirefox = !!browser.runtime?.getBrowserInfo` — **runtime**, separate mechanism: tab attributes (`cookieStoreId` / `isInReaderMode` vs `groupId`), favicon allowlist, compression.
- `tools/buildManifest.ts` — background as `scripts[]` (FF) vs `service_worker` (Chromium).

FF **dev** downgrades the manifest to MV2 and renames `action` → `browser_action`. FF production stays MV3.

## Dev-mode HMR hack

`tools/manifestPlugin.ts` rewrites each view's `index.html` to load `main.ts` from `http://localhost:<port>`, loosens `content_security_policy` for that port, and re-injects when `chokidar` sees a change under `src/**/*.html`. `<port>` starts as the configured port and re-resolves from the dev server on `listening`, so a busy 5173 doesn't 404 the pages.
