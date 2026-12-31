# Three-tier TanStack Query persistence and Show Progress split

Trakify persists server state in IndexedDB via `@tanstack/angular-query-persist-client` using a
zero-dependency native IndexedDB persister, keeping only OAuth tokens, user configuration, and
Favorites in `localStorage`. TanStack Query v5 defaults (`staleTime: 0`, `gcTime: 5 minutes`,
`refetchOnWindowFocus: true`) suit live ephemeral pages but break offline-first library caching,
while persisting every query forever bloats the single dehydrated startup snapshot. Queries are
therefore divided into three explicit tiers.

## Three persistence tiers

- **Tier 1 — Core Synced library (`meta: { persist: true }`, `staleTime: Infinity`,
  `gcTime: Infinity`)**: watched Shows, Hidden Shows, bulk Show Progress overview, Watchlist, custom
  lists, list items, last-activity marker, Show and Episode translations, Watchlist S1E1 Episodes,
  Statistics (`stats`), and bounded **History page 1** (latest 50 Plays). Freshness is driven
  exclusively by Trakt's `lastActivity` Sync and mutations rather than focus/mount refetches.
  Because the set is naturally bounded by the User's Trakt account (and History dehydration is
  capped to page 1) and pruned by Sync orphan cleanup, `gcTime` stays `Infinity` so the library
  never expires after weeks away from the app.
- **Tier 2 — Visited detail, TMDB cache, and bounded Weekly discovery (`meta: { persist: true }`, `gcTime: 14 days`,
  `refetchOnWindowFocus: false`)**: TMDB Show, TMDB Season, TMDB
  Episode, Trakt Episode, Trakt Show, per-Show detailed Show Progress (`staleTime: Infinity` in-session),
  and **Weekly discovery (`watchedShows`) page 1** (`staleTime: 15 minutes`, trimmed to page 1 on
  dehydration). Any Show opened from
  Search, discovery, Upcoming, or History creates entries here even if never added to the library.
  The 14-day TTL acts as automatic expiry so browsed Shows do not accumulate forever in the startup
  snapshot. On cold start, restored `tmdbShow` and `tmdbShowDetail` entries—as well as restored
  `tmdbEpisode` and `tmdbSeason` entries whose artwork (`still_path` / `poster_path`) was missing
  when cached—are invalidated once on browser idle after IndexedDB hydration so cached artwork
  paints immediately without competing TMDB refetches during LCP, and newly uploaded Show, Season,
  or Episode artwork swaps in without in-session refetch spam. When `lastActivity.episodes.watched_at`
  advances or a Show's `showsProgressOverview` (`completed`, `aired`, `last_watched_at`) changes
  during Sync, cached per-Show `showProgress` entries are invalidated so cross-device Plays and
  newly aired Episodes never leave stale Season checkmarks for up to 14 days.
- **Tier 3 — Ephemeral, memory-only (TanStack defaults, `persist` unset or `false`)**: Search, non-weekly
  discovery chips (`anticipated`, `trending`, `popular`, `recommended`, `played`), Show People,
  People profile & credit queries (`person`, `personShows`, `personTmdbLookup`, `tmdbPerson`),
  People-page-only `tmdbShow` summaries for Shows not yet in the User's library (explicitly marked
  `meta: { persist: false }` with `DISCOVERY_GC_TIME`, and promoted to Tier 2 if the Show is opened
  or enters the library), full-show Episodes map (all with 15-minute `staleTime` and
  `refetchOnWindowFocus: false`), Upcoming airings, and failed queries. These stay out of IndexedDB
  so snapshots remain small and time-sensitive views stay live.

## Why Tier 1 and Tier 2 are not merged

Merging both persisted tiers into one `gcTime` forces a bad trade-off in either direction:

- Merging to `Infinity` retains every Show, Season, and Episode ever glanced at in Search or
  discovery forever, steadily slowing cold-start IndexedDB hydration.
- Merging to `14 days` wipes the User's entire Synced library after two weeks of inactivity,
  triggering an unnecessary full Trakt Sync even when nothing changed.

## Show Progress overview vs. per-Show detail

Bulk `showsProgressOverview` (Tier 1) and per-Show `showProgress` (Tier 2) are stored under separate
query keys because they come from different Trakt endpoints with different lifecycles (ADR 0003):

- `showsProgressOverview` comes from `/sync/progress/watched` in ~1–2 bulk requests during Sync and
  holds only the compact summary (`aired`, `completed`, `last_watched_at`, `last_episode`,
  `next_episode`) for the Progress list, Statistics, and Search.
- `showProgress` comes from `/shows/:id/progress/watched` on demand when opening a Show, Season, or
  Episode page and carries the full `seasons` breakdown.

Only the small header summary overlaps; keeping them separate eliminates the fragile manual merge
that previously copied loaded `seasons` onto every bulk Sync response, and lets optimistic Episode
mutations patch both keys cleanly.

## Bounded History page-1 and Statistics persistence

`stats` (`/users/me/stats`) is a small, fixed-size summary whose Episode minutes change only when
`lastActivity.episodes.watched_at` advances or when a Play is added/removed, so it fits cleanly in
Tier 1.

History (`/users/me/history/episodes`) remains fetched on demand rather than pre-fetched during Sync
(ADR 0004), but with IndexedDB replacing `localStorage`, persisting **only page 1** (the latest 50
Plays) gives instant History tab loads and preserves post-reload Episode-to-History view transitions
(ADR 0010) without letting scrolled infinite-query pages grow the startup snapshot. On dehydration,
extra History pages beyond page 1 are trimmed; when `lastActivity.episodes.watched_at` advances or
when `ExecuteService` mutates Plays, the History query is reset/invalidated so only page 1 refetches
instead of re-fetching deep scrolled pages.

## Write coalescing, deduplication, and view-transition deferral

`@tanstack/query-persist-client-core` triggers `persistClient` on every `QueryCache` `added`,
`updated`, or `removed` event, including ephemeral Tier 3 queries. To prevent full-cache IndexedDB
structured-clone storms from blocking the main thread during route transitions,
`QueryPersistenceService` skips writes whose persisted-query signature (`persistedClientSignature`)
has not changed, and `createIndexedDbPersister` coalesces concurrent/queued writes (latest-wins per
batch, strictly ordered around `removeClient` and `restoreClient`) and defers writes until an active
`ViewTransition` settles (flushing immediately on `pagehide`, `visibilitychange: hidden`, or
`restoreClient`).

## Consequences

Every new TanStack Query must choose a tier explicitly: omit `meta: { persist: true }` for Tier 3
ephemeral data, or opt into persistence and declare whether it belongs to Sync-managed Tier 1
(`gcTime: Infinity`) or auto-expiring Tier 2 (`gcTime: 14 days`, registered in the Tier 2 key
prefix set). When promoting an existing query to a longer `gcTime` while `getObserversCount() === 0`,
remove and rebuild the `Query` entry (see `setEpisodeQueryTier` and `promoteTmdbShowPersistence`) so
TanStack Query clears any previously armed shorter GC timer instead of evicting the promoted entry.
Any optimistic Episode mutation must update both `showsProgressOverview` and any cached
per-Show `showProgress` entry, and invalidate `history` (trimmed to page 1) and `stats`. Any Sync
that observes a newer `episodes.watched_at` (or changed `showsProgressOverview` counts) must
invalidate `stats`, reset/invalidate `history`, and invalidate affected cached `showProgress`
entries.
