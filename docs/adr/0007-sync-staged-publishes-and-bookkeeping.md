# Sync pipeline: staged publishes, bookkeeping and failure isolation

ADR 0003 defines _what_ the sync fetches. This ADR defines _how_ the results are written into
`QueryClient`, when the list UI is allowed to repaint, and which bookkeeping markers survive a
partial failure.

## Server state lives in IndexedDB-persisted TanStack Query

All Synced Trakt data and on-demand TMDB/translation lookups live in TanStack Query (`QueryClient`)
and persist to IndexedDB (`trakify-query-cache`) via `QueryPersistenceService` and
`src/app/core/query/query-persistence.ts` (ADR 0015). Only tiny client-only state (OAuth tokens,
`config`, and `favorites`) remains in `localStorage`.

Services expose reactive `computed()` views backed by `QueryClient` cache subscriptions, while
`SyncService` acts as a thin orchestrator over `QueryClient`.

## One publish per phase, not one per step

A sync writes many queries. Publishing each step immediately makes the list UI jump once per step.
Instead, bulk sync methods accept a `StageCommit` callback (`StageSyncOptions`) that collects
`QueryClient.setQueryData` writes without committing them yet, and `SyncService` flushes each phase
inside `notifyManager.batch(...)`.

- The bulk phase (`showsWatched`, `showsHidden`, `showsProgressOverview`, `watchlist`, `lists`)
  flushes _mid-sync_ in a single batch after all bulk requests settle.
- Detail steps (`listItems`, Show and Next Episode translations, Watchlist S1E1 episodes, orphan
  cleanup) read the freshly published bulk queries and flush in a second batch.
- Without that mid-sync flush, detail steps would read pre-sync values, skip work, or evict freshly
  synced entries as orphans.

## Concurrent callers share one request

In-flight request deduplication is owned by TanStack Query (`queryClient.ensureQueryData` /
`queryClient.fetchQuery` keyed by `queryKeys`). Page queries, the optimistic executor, and sync
helpers share the same in-flight promise whenever they target the same query key, rather than each
firing a duplicate HTTP request.

## Blocking failures and item failures are different

A sync failure is one of two kinds:

- **Blocking**: a top-level batch rejected. The cache's state is unknown, so the sync must be retried
  rather than recorded as done.
- **Item**: one isolated resource failed. Only that resource is missing; the rest of the sync is
  valid. Each isolated syncable resolves `0` on success and `1` on failure, and the batch reports
  the total so the summary stays item-accurate.

The bookkeeping follows from that split:

- A blocking failure returns early and writes nothing.
- The `lastActivity` query (`queryKeys.lastActivity()`) is the baseline for the incremental diff, so
  it advances only on a completely clean sync (`failures.items === 0`). Withholding it on an item
  failure keeps `syncAll` true on the next sync, retrying the failed items.
- When `episodes.watched_at` advances, `completeSync()` invalidates `stats`, resets/invalidates
  `history` (page 1, ADR 0004 & ADR 0015), and invalidates cached per-Show `showProgress` queries.
- `config.lastFetchedAt.sync` is written whenever no blocking failure occurred. The staleness window
  is satisfied by a partial sync; gating it on perfection turned one unavailable resource into a
  forced full re-sync on every page load.

Cache format versioning is handled by `QUERY_CACHE_BUSTER` in `src/app/core/config/constants.ts`.
Bump it when the persisted query shape changes so `@tanstack/angular-query-persist-client` discards
incompatible IndexedDB snapshots and triggers a fresh Sync. On startup,
`cleanupLegacyServerCacheStorage()` performs a one-time removal of pre-migration `localStorage`
server-cache keys.

## Only a real logout may drop the cache

A cold start with an expired access token reports "logged out" until `AuthService.refresh()`
resolves. That is not a logout. Wiping the IndexedDB-hydrated `QueryClient` in that window leaves
the progress list empty for the rest of the session, because the following incremental sync skips
re-fetching already-recorded activity.

`SyncService` waits for `QueryPersistenceService.whenRestored()` before evaluating
`shouldSyncOnLogin()`, and only calls `resetSubjects()` on a real logged-in → logged-out transition.
When a real logout runs in `AuthService.logout()`, `QueryPersistenceService.clearCache()` clears
both the in-memory `QueryClient` and IndexedDB, while `config` survives with `lastFetchedAt.sync`
reset to `null` so the next login triggers a fresh Sync.

Staleness is never decided by the timestamp alone. `showService.hasShowsWatchedCache()` is consulted
as well, because a logout or cleared IndexedDB leaves no cached data behind a recent timestamp. It
checks whether the query entry exists (`!== undefined`), not whether it is non-empty: an account
with nothing watched caches `[]`, and treating that as "no data" would re-sync on every page load.

## Identity and eviction

- List items are keyed by the numeric Trakt id (`queryKeys.listItems(listId)`), not the slug. Trakt
  refuses some numeric list slugs (e.g. `"1"`) with "List is private or does not exist" (403), while
  the id always resolves. Lists are still looked up by slug for routing.
- Orphan cleanup removes cached entries whose Trakt id no longer belongs to any synced show. It runs
  against fresh bulk data, so freshly synced entries survive and genuine orphans are evicted.
- The watchlist pre-fetches S1E1 (tagged Tier 1) because the page shows its air date and sorts by
  it. A show that has not premiered has no S1E1 and Trakt answers 404; that is a permanent "no such
  episode", not a sync failure, so it is tolerated. Shows reporting no aired episodes are skipped.
- Per-show episode detail and TMDB season data are deliberately not pre-fetched (ADR 0003). Only the
  next episode's translation is fetched, cache-skipping, so the progress list's next-episode line
  stays translated.

## Consequences

A new bulk sync step must accept `StageSyncOptions` and stage its `QueryClient` write before the
mid-sync flush that detail steps depend on. A new persisted query must declare its tier (ADR 0015),
and a new marker must state whether it describes content (withhold on item failure) or format
(bump `QUERY_CACHE_BUSTER`).
