import type { RateLimitConfig } from '@core/http/rate-limit';
import type { SyncTarget } from '@type/Sync';
import { queryKeys } from '@core/query/query-keys';

export const SM = '576px';
export const LG = '992px';

export const LIGHT_THEME_COLOR = '#f6fef7';
export const DARK_THEME_COLOR = '#08100c';

export const TRAKT_CLIENT_ID = '85ac87a505a1a8f62d1e4284ea630f0632459afcd0a9e5c9244ad4674e90140e';
export const TMDB_API_KEY = '949b166e3a19c600275ad9d4709e8e1c';

export const IMAGE_PREFIX_W185 = 'https://image.tmdb.org/t/p/w185';
export const IMAGE_PREFIX_W300 = 'https://image.tmdb.org/t/p/w300';
export const IMAGE_PREFIX_W500 = 'https://image.tmdb.org/t/p/w500';
export const IMAGE_PREFIX_W780 = 'https://image.tmdb.org/t/p/w780';
export const IMAGE_PREFIX_W1280 = 'https://image.tmdb.org/t/p/w1280';
export const IMAGE_PREFIX_ORIGINAL = 'https://image.tmdb.org/t/p/original';

export const TMDB_SHOW_EXTENDED_STRING =
  '?append_to_response=videos,external_ids,aggregate_credits';

export const SNACK_BAR_MIN_DURATION_MS = 2000;
export const EPISODE_BATCH_WINDOW_MS = 1000;
export const EPISODE_STILL_TRANSITION_NAME = 'episode-still';
export const SYNTHETIC_EPISODE_TRAKT_ID = 0;
export const EPISODE_URL = /\/shows\/s\/([^/]+)\/season\/(\d+)\/episode\/(\d+)/;

export const TRAKT_PAGE_SIZE = 250;
export const SHOWS_PAGE_SIZE = 20;
export const PAGED_SLICE_HISTORY_MAX_ENTRIES = 100;
export const DEFERRED_SHOW_ROW_START_INDEX = 6;
export const RETURNING_SHOW_EAGER_ROW_RADIUS = DEFERRED_SHOW_ROW_START_INDEX;
export const HISTORY_PAGE_SIZE = 20;
export const HISTORY_WARM_TIMEOUT_MS = 500;
export const UPCOMING_DAYS = 33;
export const UPCOMING_PAGES_TO_FETCH = 6;

export const QUERY_ERROR_NOTICE_DEDUPE_WINDOW_MS = 5000;
export const QUERY_ERROR_NOTICE_DURATION_MS = 8000;

export const STYLESHEET_REMOVAL_TIMEOUT_MS = 5000;
export const COLLAPSED_OVERVIEW_LINES = 6;
export const OVERFLOW_TOLERANCE_PX = 2;

export const ARTWORK_LINK = '.image-link';
export const ARTWORK_OPEN_HASH = '#artwork=';
export const TRAILER_OPEN_HASH = '#trailer';

export const ALL_SYNC_TARGETS: ReadonlySet<SyncTarget> = new Set([
  'progress',
  'watchlist',
  'lists',
  'listItems',
]);
export const EMPTY_SYNC_TARGETS: ReadonlySet<SyncTarget> = new Set();

export const DEFAULT_RATE_LIMIT_CONFIG: RateLimitConfig = {
  concurrency: 8,
  attempts: 3,
  retryAfterFloorMs: 1000,
  retryAfterCapMs: 60_000,
  backoffMultiplier: 2,
  random: Math.random,
};

export const TMDB_RATE_LIMIT_CONFIG: RateLimitConfig = {
  ...DEFAULT_RATE_LIMIT_CONFIG,
};

// Keep in sync with the IndexedDB prefetch block in public/prefetch-shows.js.
export const QUERY_CACHE_DB_NAME = 'trakify-query-cache';
export const QUERY_CACHE_DB_VERSION = 1;
export const QUERY_CACHE_STORE_NAME = 'cache';
export const QUERY_CACHE_KEY = 'queryClient';
export const QUERY_CACHE_BUSTER = 'v1';
export const TIER_2_GC_TIME = 14 * 24 * 60 * 60 * 1000;
export const TMDB_COLD_START_REVALIDATE_DELAY_MS = 1500;
export const DISCOVERY_STALE_TIME = 15 * 60 * 1000;
export const DISCOVERY_GC_TIME = 5 * 60 * 1000;

export const TIER_1_QUERY_DEFAULTS = {
  staleTime: Infinity,
  gcTime: Infinity,
  refetchOnWindowFocus: false,
  meta: { persist: true as const },
};

export const TIER_2_QUERY_DEFAULTS = {
  staleTime: Infinity,
  gcTime: TIER_2_GC_TIME,
  refetchOnWindowFocus: false,
  meta: { persist: true as const },
};

export const LEGACY_SERVER_CACHE_STORAGE_KEYS: readonly string[] = [
  'lastActivity',
  'showsWatched',
  'showsTranslations',
  'showsProgress',
  'showsProgressOverview',
  'showHidden',
  'showsEpisodes',
  'showsEpisodesTranslations',
  'tmdbShows',
  'tmdbSeasons',
  'tmdbEpisodes',
  'watchlist',
  'lists',
  'listItems',
  'syncStoreVersion',
];

const HISTORY_KEY_PREFIX = queryKeys.history()[0];
const WATCHED_SHOWS_KEY_PREFIX = queryKeys.watchedShows()[0];

export const TRIMMED_INFINITE_KEY_PREFIXES = new Set<unknown>([
  HISTORY_KEY_PREFIX,
  WATCHED_SHOWS_KEY_PREFIX,
]);

export const TIER_2_KEY_PREFIXES = new Set<unknown>([
  queryKeys.tmdbShows()[0],
  queryKeys.tmdbShowDetails()[0],
  queryKeys.tmdbSeasons()[0],
  queryKeys.tmdbEpisodes()[0],
  queryKeys.shows()[0],
  queryKeys.episodeDetails()[0],
  queryKeys.showProgresses()[0],
  WATCHED_SHOWS_KEY_PREFIX,
]);
