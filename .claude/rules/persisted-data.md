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
- `favIconUrl` is stored raw; records and backups up to v0.2.0 hold it lz-string compressed → read only through `decodeFavIcon`. Not migrated: old backups need the decoder anyway.

## Backups

Backup files live on users' disks forever → format change bumps the version (`TBTH1` magic, `tabitha: 1`) and keeps decoding every older one.
