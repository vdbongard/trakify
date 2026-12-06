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
  lists, list items, last-activity marker, Show and Episode translations, and Watchlist S1E1
  Episodes. Freshness is driven exclusively by Trakt's `lastActivity` Sync and mutations rather than
  focus/mount refetches. Because the set is naturally bounded by the User's Trakt account and pruned
  by Sync orphan cleanup, `gcTime` stays `Infinity` so the library never expires after weeks away
  from the app.
- **Tier 2 — Visited detail and TMDB cache (`meta: { persist: true }`, `gcTime: 14 days`,
  `staleTime: Infinity` in-session, `refetchOnWindowFocus: false`)**: TMDB Show, TMDB Season, TMDB
  Episode, Trakt Episode, Trakt Show, and per-Show detailed Show Progress. Any Show opened from
  Search, discovery, Upcoming, or History creates entries here even if never added to the library.
  The 14-day TTL acts as automatic expiry so browsed Shows do not accumulate forever in the startup
  snapshot. On cold start, restored `tmdbShow` entries are invalidated once right after IndexedDB
  hydration so cached posters paint immediately and updated Show artwork for returning or newly
  aired Shows swaps in without in-session refetch spam.
- **Tier 3 — Ephemeral, memory-only (TanStack defaults, `persist` unset)**: Search, discovery lists,
  History (ADR 0004), Upcoming airings, Statistics, Show People, and failed queries. These stay out
  of IndexedDB so snapshots remain small and time-sensitive views stay live.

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

## Consequences

Every new TanStack Query must choose a tier explicitly: omit `meta: { persist: true }` for Tier 3
ephemeral data, or opt into persistence and declare whether it belongs to Sync-managed Tier 1
(`gcTime: Infinity`) or auto-expiring Tier 2 (`gcTime: 14 days`, registered in the Tier 2 key
prefix set). Any optimistic Episode mutation must update both `showsProgressOverview` and any cached
per-Show `showProgress` entry.
