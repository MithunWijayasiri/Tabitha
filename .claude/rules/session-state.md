---
paths:
  - "extension/src/core/state/**"
  - "extension/src/core/types/**"
  - "extension/src/core/utils/database.ts"
  - "extension/src/core/utils/serialize.ts"
  - "extension/src/core/utils/saveSession.ts"
  - "extension/src/core/utils/getSession.ts"
  - "extension/src/core/utils/messages.ts"
  - "extension/src/background/**"
---

# Session state

Stores (`src/core/state/`) are IIFE singletons with a curated API, not raw writables. Mutate only through that API — `sessions.put()` logs an error when the id isn't in the store. New curated store or alias → add it to `unsettableStore` in `/eslint.config.js`, which bans direct writes by name.

## Cross-context sync

Each context (background, popup, full view, options) has its own copy of the stores. Both channels required:

- Settings → `storage.onChanged` (settings only; not `selectionId`).
- Sessions and selection → delta messages via `sendMessage`. Every mutation message (not `selectionChanged`) drops a pending undo (delete, tab/window removal) in open views → never broadcast a mutation without a change.

Undo of a tab/window removal writes through `sessionStore.revertSession`, which compares the whole stored record in the write transaction: another view's change can land before its message does, and `replaceTag` leaves `dateModified` alone.

Undo of a tab closed in the current session reopens its address (`reopenTab`), so page history is lost. `browser.sessions.restore` would keep it, but needs the `sessions` permission, whose new warning disables the extension on update until re-approved.

## Write queue

Every `sessions` mutation goes through one FIFO queue (`createSerializer`, `serialize.ts`); background has its own instance.

- New mutation → add it to the queue.
- Internal calls from inside a queued slot use the raw functions — re-queueing deadlocks.
- `add` returns `undefined` when nothing was saved (user already notified) → "no new id", not failure.
- Queues are per-context: background and popup saves can still race on the `lastSaved` guard. `saveSession` reads it after the tab read to narrow the gap; closing it needs popup saves routed through background.

## `currentSession`

- Owned by `currentSession.ts`; browser effects injected as ports (tested in `currentSession.test.ts`). `sessions.ts` wires real ports.
- `ready` settles after the first read attempt, failure included — gating on success hangs `load()` forever.
- Failed read → `undefined`; every `get(currentSession)` reader guards.
- `settings.currentWindowOnly` scopes the live read and popup saves alike (`getSession` second argument) — one without the other saves tabs the view doesn't show. Background saves ignore it: they have no window of their own.
- `getTabs` drops Tabitha's own pages and tabs without a URL (not restorable); `getSession` drops windows left without tabs → live windows can be missing from `currentSession`.

## `selection`

- `selectById` hydrates async; request counter → last request wins. Returns `true` only when the requested session landed; `select` broadcasts only then.
- Missing record or failed read → `fallBackToCurrent`: this view only, no broadcast, no `selectionId` write — a local read error must not replace the selection other contexts share. "Is current selected?" → check `selection`, not `settings.selectionId`.
- Views open on the current session: `load()` resets `selectionId`, which only keeps already open views in step.
- `loaded` → `true` only after a full read; `TagFilter` resets the shared tag filter when a loaded list lacks the tag.
- Updating the already selected session → `selection.set`, not `selectById` — that supersedes a newer selection still hydrating. Another context's change → `refreshSelection`, which claims no request.

## `filtered`

Filtering deserializes every record, so the last result is cached when only `sortMethod`/`tagsFilter` change. Identical filter options → change came from `sessions` → cache invalidated. Generation counter drops out-of-date queries.

## Two session shapes

Lists hold hundreds of tabs; windows must never be resident in list context.

- `SessionSummary` — list shape, no `windows`; `sites` (top domains counted at save) drives the row breakdown.
- `Session` — adds `windows`. Held only by `sessions.selection` and `currentSession`.
- `iterateSessions`/`filterSessions` pass on summaries and skip records without `windows`; `iterateSessions` resolves to the stored total → total − listed = skipped; `sessionStore.hydrate` is the only route to windows; `sessions.put()` takes a `Session`, stores a summary.
- Title/tag edits → `sessions.patch(id, fields)`: merges into the stored record in one transaction. `put` of a pre-modal snapshot would restore tabs another context removed, or recreate a session it deleted.
- Tag rename/delete → `sessions.replaceTag(from, to?)`: the settings key and every session tagged `from` change together, else the old name lives on as a tag. `Autosave` sessions are never retagged — pruning deletes by that name.
- Trusting a list item to have `windows` reintroduces the memory regression.
