# E2E harness: hermetic traffic, seeded state and recorded transitions

The Playwright suite runs against the real app with every network request answered locally. These
are the rules that keep it hermetic and make the UI states it needs reproducible.

## Block first, mock second

`blockExternalTraffic` intercepts all real Trakt/TMDB traffic and answers 404 JSON, so a test never
leaves the host. It is registered first; the specific `mockTrakt`/`mockTmdb` handlers are registered
afterwards. Playwright evaluates route handlers in reverse registration order, so the specific
handler wins.

## Artwork is mocked at the size TMDB serves

`image.tmdb.org/t/p/<size>/...` is answered with a stand-in of the real aspect ratio: 16:9 stills at
`w300`, 2:3 posters across all TMDB poster sizes (`w92`–`w780`, via `mockTmdbPosterSizes`). The 1x1
PNG `blockExternalTraffic` installs would hide aspect-ratio bugs, and it makes `NgOptimizedImage`
warn (NG02952) about every image. The artwork mock is registered after `blockExternalTraffic`.

`gate` holds an answer back until it resolves, and `delayMs` delays a response, for testing what a
view shows while an image or its owning response is still on its way. For an artwork response that
also delays the artwork link, which the lightbox tests rely on: the link must still open in the
lightbox when it appears late.

## Seeded state mirrors the app's own bookkeeping

`seed.ts` seeds server query data directly into IndexedDB (`trakify-query-cache`, via
`seedQueryCache`) using the app's `queryKeys` (`src/app/core/query/query-keys.ts`) and `QUERY_CACHE_BUSTER` from
`src/app/core/config/constants.ts`, while writing only client-only state (OAuth tokens, `config`,
and `favorites`) into `localStorage` before any app code runs. Because `seed.ts` imports
`QUERY_CACHE_BUSTER` directly, seeded IndexedDB snapshots stay aligned with the app's cache buster
automatically (and tests can override `queryCacheBuster` when testing mismatch invalidation).

Fixtures are hand-crafted builders whose shape matches the Trakt/TMDB responses and the query data
the app persists in IndexedDB. Two progress shapes exist and are not interchangeable (ADR 0015):

- `showsProgressOverview` (`queryKeys.showsProgressOverview()`, Tier 1) is the compact bulk map the
  Progress list, Search, and Statistics read.
- `showProgress` (`queryKeys.showProgress(showId)`, Tier 2) is the detailed per-show query filled on
  demand by the Show, Season, and Episode pages.

The shared watched-show seed builds the watchlist, progress overview, per-show progress, episodes
and TMDB rows together. A History fixture that models a rewatch lists the same Episode twice, with
the first Play being the one the tests follow.

## Transitions are recorded from the router

`e2e/helpers/transitions.ts` records the view-transition names of every transition the router starts:
the old view's before the update, the new view's after it — still before the browser takes its
snapshot of the new view, which is the moment a name has to be on the element. The recorded names
exclude empty captures.

The still's transition is stretched so the browser's pseudo tree can be read while it runs; the real
transition is over in a quarter second and tests that inspect what was put on it need longer. The
helper name must match `EPISODE_STILL_TRANSITION_NAME`.

## Real services, stubbed requests

Where a component reads query options that the route also uses, the spec injects the real service
and stubs only the request. That keeps the component and the route warming the same query.

Tests that need a request in flight resolve it on a macrotask, so the observer subscribes while the
request is running, as it does against a real API. An instant mock would let the page pipeline finish
first and a mounting observer would legitimately refetch stale data.

## Consequences

A new endpoint needs a fixture and a mock handler registered after `blockExternalTraffic`. A new
seeded store needs its key and, where relevant, the version marker. A new named artwork surface
needs its transition name asserted through the recorder.
