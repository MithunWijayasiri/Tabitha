---
paths:
  - "extension/src/core/utils/storage.ts"
  - "extension/src/core/utils/database.ts"
  - "extension/src/core/state/settings.ts"
  - "extension/src/core/types/extension.ts"
  - "extension/src/core/utils/backup/**"
---

# Persisted data compatibility

Users upgrade from any earlier version, skipping versions.

## Settings

- New key → default in the `settings` IIFE. No migration.
- Renamed/retyped key → migrate in background `onInstalled` (`reason === "update"`): read old, write new, remove old.
- Removed key → delete it in that migration, else it persists forever.

## Sessions (IndexedDB `tabitha`)

- Record shape or index change → bump DB version + new branch in `SessionStore.upgradeSessions`.
- Branches run cumulatively from the user's old version — each must handle data from every earlier branch.
- `upgradeSessions` is passed as a bare callback — never touch `this`.
- `favIconUrl` is stored raw. Records from v0.2.0 and earlier hold it lz-string compressed, no longer decoded → such tabs show the fallback icon. Deliberate: dropped before the first store release.

## Backups

Backup files live on users' disks forever → format change bumps `BACKUP_VERSION` (`tabitha` key) and keeps decoding every older one. Exception: compressed `.tab` files (up to v0.2.1), dropped before the first store release.
