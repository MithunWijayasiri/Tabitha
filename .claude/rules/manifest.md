---
paths:
  - "extension/tools/**"
  - "extension/vite.config.ts"
  - "extension/svelte.config.js"
  - "extension/package.json"
---

# Build, manifest and store review

Read `docs/BUILD.md` before changing `tools/`, either vite config, `svelte.config.js` or the manifest.

- `firefoxId` (`tools/constants.ts`) — never change it; AMO identifies the add-on by it for updates.
- Permissions only from `extension.permissions(firefox)` in `tools/constants.ts`. Least privilege; non-core feature → `optional_permissions` + runtime request.
- New permission with a new install warning → Chromium disables the extension on update until re-approved. Treat as breaking release.
- Loosened CSP is dev-only.
- AMO: `npm ci` + `npm run build:ff` from clean checkout must reproduce shipped files. Deps only from npm via `package-lock.json`. Minify, never obfuscate.
