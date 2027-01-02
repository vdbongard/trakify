# Optimistic mark-as-seen

Marking an episode seen runs through a TanStack Query mutation in `ExecuteService` that snapshots
affected `QueryClient` entries, applies the optimistic update immediately, calls Trakt, and
automatically rolls back the snapshot if the API request fails. The UI therefore moves on the tap
while staying consistent with Trakt on error, and the follow-up sync converges the watched/watchlist
queries with the server.

## The optimistic update owns the advance

`ShowService.markEpisodeSeen` advances the common fields (`completed`, `next_episode`,
`last_watched_at`) in both `showsProgressOverview` (Tier 1) and the cached per-Show `showProgress`
detail query (Tier 2, ADR 0015) when present, publishing new immutable query values via
`QueryClient.setQueryData`. It returns whether the watched episode was the current next episode,
i.e. whether the caller still has to converge the following episode with a TMDB lookahead.

The lookahead rules:

- Without a TMDB id there is nothing to look ahead with, so the synthetic advance from the optimistic
  mark stays until the next sync replaces it.
- A failing lookahead must not hang the mark: it falls through without advancing.
- When no further episode exists, the query data converges to the same "no next" state the server
  would report.
- While the real next episode is being fetched, the query data keeps a synthetic next episode
  carrying the real season/number. That keeps the Show page's lazy query keys stable and never
  blanks the episode block, so there is no layout shift.

The synthetic episode uses a sentinel Trakt id (`0`). It is a network-free approximation with no
real Trakt entry, so its id can never match a real episode; consumers must fall back to
season/number when matching.

## Automatic rollback and concurrency via TanStack Query

Every server mutation across `ExecuteService` (marking/unmarking an Episode, Season, or Show,
toggling Watchlist, hiding/unhiding a Show, removing a List) and `DialogService` (creating a List,
managing List memberships, and editing List items) runs through a TanStack Angular Query
`injectMutation` with scoped `mutationKeys` (`src/app/core/query/query-keys.ts`).

- `onMutate` cancels affected queries via `context.client.cancelQueries`, snapshots only the
  affected `QueryClient` entry/item slice, and applies the immutable optimistic update.
- `onError` restores that slice directly when no other mutation for the same scope is still in
  flight (`context.client.isMutating(...) === 1`), or marks overlapping show progress queries stale
  (`refetchType: 'none'`) so in-flight mutations are never clobbered.
- `onSettled` / `onSuccess` gate post-mutation syncs and invalidations on
  `context.client.isMutating(...) === 1` (TkDodo's concurrent optimistic updates pattern), avoiding
  windows of inconsistency when multiple mutations overlap.
- Rapid Season episode clicks coalesce into a single TanStack mutation per 1-second batch window so
  a failed batch rolls back every clicked episode atomically in one `onError` handler.
- UI pending states (`ShowComponent`, `EpisodeComponent`) derive directly from `injectIsMutating`
  instead of passing mutable `WritableSignal<LoadingState>` flags into `ExecuteService`.

## Un-marking restores the real episode

`ShowService.unmarkEpisodeSeen` patches both `showsProgressOverview` and any cached per-Show
`showProgress` entry. Un-watching the earliest unwatched episode makes it the next episode again,
and restoring the real episode (with its own metadata) undoes the synthetic advance. Un-watching a
later episode leaves the next episode untouched.

## When there is no local record

A show that was never opened has no per-Show `showProgress` detail query. If it also has no
`showsProgressOverview` entry yet, there is nothing optimistic to advance; the API round-trip and
the follow-up sync populate the queries. The "Adding new show..." toast is limited to shows not yet
in the watched list, so it does not reappear on every mark while a sync is still running.

The toast belongs to the very first watched episode of a show. The decision is captured before the
optimistic mark (which increments `completed`), so marking a later episode while the first sync is
still in flight does not show it again.

A watched show should not linger on the watchlist, so marking an episode removes it from the
watchlist. A watchlist-only show keeps its watchlist entry; removing it is the explicit "remove from
watchlist" action. Watchlist-only shows still need a sync so the watched/watchlist queries converge
with the server.

## History and Statistics are invalidated, not patched

History is fetched on demand with only page 1 persisted (ADR 0004 & ADR 0015), and `stats` is a
server-computed summary, so neither is patched optimistically. Whenever a Play is added or removed,
`ExecuteService` resets/invalidates the History query (via `invalidateHistoryQuery`, trimming to
page 1) and invalidates `queryKeys.stats()` so mounted views refetch cleanly.

`firstValueFrom` is used rather than `lastValueFrom` for the 1-second episode batch queue: it keeps
`take(1)` semantics because the batched stream never completes, so `lastValueFrom` would hang on
batched marks.

## Queries publish immutable copies

`ShowService` and `ExecuteService` write shallow/immutable copies to `QueryClient.setQueryData`
rather than mutating cached objects in place. Angular signals subscribing to the query cache
therefore see a new reference and immediately refresh Mark as seen/unseen controls.

## Consequences

A new optimistic mutation must snapshot every `QueryClient` key it touches and restore those
snapshots on error, declare whether it needs a follow-up sync, whether it may show the first-episode
toast, and update both `showsProgressOverview` and any cached per-Show `showProgress` entry.
Anything that matches an episode must handle the sentinel id.
