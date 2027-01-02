# Development

Commands and tips for working on Tabitha. How the build works: [`BUILD.md`](./BUILD.md).

Needs Node 22.23.4+. Run `npm install` at the repo root (`extension/` and `sites/` are npm workspaces).

## Root

Run from the repo root.

| Command | What it does |
| --- | --- |
| `npm run check` | `svelte-check` and `astro check` |
| `npm run lint` | Prettier check (whole repo) and ESLint |
| `npm run format` | Prettier write (whole repo) |

## Extension

Run from `extension/`.

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run dev:ff` | Dev build with hot reload, Chromium / Firefox |
| `npm run build` | Chromium production build → `dist/chrome/` |
| `npm run build:ff` | Firefox production build → `dist/firefox/` |
| `npm run open` / `npm run open:ff` | Open a clean browser profile with the build loaded |
| `npm run check` | `svelte-check`, the only type check |
| `npm test` | All unit tests |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run test:coverage` | Unit tests with coverage → `coverage/lcov.info` |
| `npm run test:e2e` | Build and run E2E in both browsers |
| `npm run test:e2e:chrome` / `npm run test:e2e:firefox` | Build and run E2E in one browser |
| `npm run clean` | Delete `dist/` |

### Run a single test

```bash
npx vitest run src/core/utils/database.test.ts

# E2E runs whatever is in dist/, so build first
npm run build && npx playwright test --project=chromium tests/chrome/sessions.spec.ts -g "test name"
npm run build:ff && npx playwright test --project=firefox tests/firefox/sessions.spec.ts -g "test name"
```

### Tips

- The dev build only works while the Vite server is running; without it every page 404s. Use a production build to share or test the real thing.
- Load a build by hand: Chromium → `chrome://extensions`, Developer mode, **Load unpacked**, `dist/chrome/`. Firefox → `about:debugging`, **This Firefox**, **Load Temporary Add-on**, any file in `dist/firefox/`.
- `HEADED=1` before an E2E command shows the browser.
- Chromium E2E needs `npx playwright install chromium` once, and again after every `@playwright/test` version change. `npm install` does not download it.
- Firefox E2E uses Selenium and your installed Firefox, because Playwright cannot load extensions in Firefox.
- `test.fail()` in a spec marks a known product bug. Delete the line when you fix the bug.

## Landing page

Run from `sites/`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Type-check and build → `dist/` |
| `npm run preview` | Serve the built page |
