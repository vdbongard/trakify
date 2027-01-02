# Sync flow

Login triggers sync in `SyncService` (`src/app/core/sync/sync.service.ts`). Skipped when `?sync=0` is in the URL.

- **Hydration wait**: `SyncService` awaits `QueryPersistenceService.whenRestored()` before evaluating the Sync gate so IndexedDB-restored `QueryClient` entries are visible before deciding whether to fetch.
- **Gate**: `shouldSyncOnLogin()` (`src/app/core/sync/sync-policy.ts`) — syncs when stale (>1h) or when `showService.hasShowsWatchedCache()` is false. Empty-array caches count as data.
- **Incremental vs. full**: Full sync on first load (no cached `lastActivity` query) or `force`; otherwise incremental diff against Trakt `lastActivity` (`queryKeys.lastActivity()`).
- **Staged publishes**: Bulk steps stage `QueryClient.setQueryData` commits via `StageCommit` and flush them inside one `notifyManager.batch()` before detail steps run; detail steps flush in a second batch (ADR 0007).
- **Bookkeeping in `completeSync()`**:
  - A blocking failure writes nothing (retry next load).
  - When `episodes.watched_at` changes, `stats`, `history` (trimmed/reset to page 1 via `invalidateHistoryQuery`), and cached per-Show `showProgress` queries are invalidated.
  - `lastActivity` advances only on a fully clean sync (`failures.items === 0`).
  - `config.lastFetchedAt.sync` (persisted in `localStorage`) advances whenever nothing blocked.
- **Persistence & cache versioning**: Server queries persist in IndexedDB (`trakify-query-cache`) via `@tanstack/angular-query-persist-client` (`src/app/core/query/query-persistence.ts`, 3-tier policy in ADR 0015). `QUERY_CACHE_BUSTER` (currently `'v1'`) versions the persisted snapshot: a mismatch discards the IndexedDB cache and triggers a fresh Sync. `e2e/helpers/seed.ts` imports `QUERY_CACHE_BUSTER` directly. On startup, `cleanupLegacyServerCacheStorage()` removes any pre-migration `localStorage` server-cache keys while leaving `config`, `favorites`, and OAuth tokens untouched.
- **Optimistic mutations & rollback**: `ExecuteService` and `DialogService` execute all user writes as TanStack Query `injectMutation` calls with scoped `mutationKeys`, cache-based optimistic updates (`onMutate`/`onError`/`onSettled`), `context.client.isMutating(...) === 1` concurrency gating, automatic rollback on error, and `history` (page 1) + `stats` invalidation (ADR 0011).
- **Traps**:
  - Trusting a recent `lastFetchedAt.sync` after caches were cleared leaves the app permanently empty — always check `hasShowsWatchedCache()` too.
  - A 404 for an unaired watchlist episode is permanent, not a failure (`syncWatchlistEpisode`).
  - Auth trap: a cold start with an expired access token emits `isLoggedIn: false` until `AuthService.refresh()` resolves. Do not `resetSubjects()` or clear IndexedDB on that transient state — reset only on a real logged-in → logged-out transition. `AuthService.logout()` clears IndexedDB via `QueryPersistenceService.clearCache()` and resets `config.lastFetchedAt.sync = null`.

Progress `nextEpisode` line: `info.service.ts` calls `episodeService.toNextEpisode()`, which falls back to the compact `showsProgressOverview` `next_episode` plus stored translation (no per-show fetch, ADR 0003). Rendered by `firstAiredDate` in `show-list-item-content.component.ts` — blank when `first_aired` is missing.
