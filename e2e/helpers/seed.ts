import type { Page, Route } from '@playwright/test';
import type { PersistedClient } from '@tanstack/angular-query-persist-client';
import {
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_DB_NAME,
  QUERY_CACHE_DB_VERSION,
  QUERY_CACHE_KEY,
  QUERY_CACHE_STORE_NAME,
} from '../../src/app/shared/query-persistence';
import { queryKeys } from '../../src/app/shared/query-keys';
import { LocalStorage } from '../../src/types/Enum';
import { defaultConfig } from './fixtures';

const SYNC_STORE_KEY = 'syncStoreVersion';
const SYNC_STORE_VERSION = 2;
const SEED_ROUTE = '/__e2e_seed__';

const QUERY_CACHE_STORE_CONFIG = {
  dbName: QUERY_CACHE_DB_NAME,
  dbVersion: QUERY_CACHE_DB_VERSION,
  storeName: QUERY_CACHE_STORE_NAME,
  key: QUERY_CACHE_KEY,
};

export const AUTH_STORAGE_KEYS: Record<string, string> = {
  access_token: 'e2e-access-token',
  id_token: 'e2e-id-token',
  refresh_token: 'e2e-refresh-token',
  token_type: 'Bearer',
  expires_at: String(Number.MAX_SAFE_INTEGER),
  access_token_stored_at: String(Date.now()),
};

export interface SeedQueryEntry {
  queryKey: readonly unknown[];
  data: unknown;
  dataUpdatedAt?: number;
  meta?: Record<string, unknown>;
}

export interface SeedQueryCacheOptions {
  buster?: string;
  timestamp?: number;
}

export interface SeedData {
  lastActivity?: unknown;
  showsWatched?: unknown;
  showsHidden?: unknown;
  showsProgress?: Record<string, unknown>;
  showsProgressOverview?: Record<string, unknown>;
  showsEpisodes?: Record<string, unknown>;
  showsTranslations?: Record<string, unknown>;
  showsEpisodesTranslations?: Record<string, unknown>;
  tmdbShows?: Record<string, unknown>;
  tmdbSeasons?: Record<string, unknown>;
  tmdbEpisodes?: Record<string, unknown>;
  favorites?: number[];
  watchlist?: unknown[];
  lists?: unknown[];
  listItems?: Record<string, unknown[]>;
  config?: unknown;
  queryCache?: SeedQueryEntry[];
  queryCacheBuster?: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hashQueryKey(queryKey: readonly unknown[]): string {
  return JSON.stringify(queryKey, (_key, value: unknown) => {
    if (!isPlainObject(value)) return value;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = value[key];
    }
    return sorted;
  });
}

export function buildPersistedQueryClient(
  entries: SeedQueryEntry[],
  options: SeedQueryCacheOptions = {},
): PersistedClient {
  const timestamp = options.timestamp ?? Date.now();
  return {
    timestamp,
    buster: options.buster ?? QUERY_CACHE_BUSTER,
    clientState: {
      mutations: [],
      queries: entries.map((entry) => ({
        queryKey: entry.queryKey,
        queryHash: hashQueryKey(entry.queryKey),
        dehydratedAt: timestamp,
        meta: { persist: true, ...entry.meta },
        state: {
          data: entry.data,
          dataUpdateCount: 1,
          dataUpdatedAt: entry.dataUpdatedAt ?? timestamp,
          error: null,
          errorUpdateCount: 0,
          errorUpdatedAt: 0,
          fetchFailureCount: 0,
          fetchFailureReason: null,
          fetchMeta: null,
          isInvalidated: false,
          status: 'success',
          fetchStatus: 'idle',
        },
      })),
    },
  };
}

async function ensureAppOrigin(page: Page): Promise<void> {
  if (page.url().startsWith('http://') || page.url().startsWith('https://')) {
    return;
  }

  const handler = (route: Route): Promise<void> =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html><body></body></html>',
    });

  await page.route(`**${SEED_ROUTE}`, handler);
  try {
    await page.goto(SEED_ROUTE);
  } finally {
    await page.unroute(`**${SEED_ROUTE}`, handler);
  }
}

async function runQueryCacheIdbOperation(
  page: Page,
  operation: { mode: 'readonly' } | { mode: 'readwrite'; client: PersistedClient },
): Promise<PersistedClient | undefined> {
  return page.evaluate(
    async ({ config, op }) => {
      return new Promise<PersistedClient | undefined>((resolve, reject) => {
        const openRequest = indexedDB.open(config.dbName, config.dbVersion);

        openRequest.onupgradeneeded = (): void => {
          const db = openRequest.result;
          if (!db.objectStoreNames.contains(config.storeName)) {
            db.createObjectStore(config.storeName);
          }
        };

        openRequest.onerror = (): void => reject(openRequest.error);

        openRequest.onsuccess = (): void => {
          const db = openRequest.result;
          const transaction = db.transaction(config.storeName, op.mode);
          const store = transaction.objectStore(config.storeName);
          let value: PersistedClient | undefined;

          if (op.mode === 'readwrite') {
            store.put(op.client, config.key);
          } else {
            const getRequest = store.get(config.key);
            getRequest.onsuccess = (): void => {
              value = getRequest.result as PersistedClient | undefined;
            };
          }

          transaction.oncomplete = (): void => {
            db.close();
            resolve(value);
          };
          transaction.onerror = (): void => {
            db.close();
            reject(transaction.error);
          };
          transaction.onabort = (): void => {
            db.close();
            reject(transaction.error);
          };
        };
      });
    },
    { config: QUERY_CACHE_STORE_CONFIG, op: operation },
  );
}

export async function seedQueryCache(
  page: Page,
  entries: SeedQueryEntry[],
  options: SeedQueryCacheOptions = {},
): Promise<void> {
  await ensureAppOrigin(page);
  const client = buildPersistedQueryClient(entries, options);
  await runQueryCacheIdbOperation(page, { mode: 'readwrite', client });
}

export function readPersistedQueryCache(page: Page): Promise<PersistedClient | undefined> {
  return runQueryCacheIdbOperation(page, { mode: 'readonly' });
}

export async function seedApp(
  page: Page,
  data: SeedData = {},
  options: { auth?: boolean } = {},
): Promise<void> {
  const payload: Record<string, string> = {};

  if (options.auth !== false) {
    for (const [key, value] of Object.entries(AUTH_STORAGE_KEYS)) {
      payload[key] = value;
    }
  }

  const config = (data.config as Record<string, unknown> | undefined) ?? defaultConfig();
  const language = typeof config['language'] === 'string' ? config['language'] : 'en-US';
  payload[LocalStorage.CONFIG] = JSON.stringify(config);
  payload[SYNC_STORE_KEY] = String(SYNC_STORE_VERSION);

  const entries: [string, unknown][] = [
    [LocalStorage.FAVORITES, data.favorites],
    [LocalStorage.LAST_ACTIVITY, data.lastActivity],
  ];

  for (const [key, value] of entries) {
    if (value !== undefined) payload[key] = JSON.stringify(value);
  }

  await page.addInitScript((storage) => {
    for (const [key, value] of Object.entries(storage)) {
      localStorage.setItem(key, value);
    }
  }, payload);

  const queryCacheEntries: SeedQueryEntry[] = [...(data.queryCache ?? [])];

  if (data.showsWatched !== undefined) {
    queryCacheEntries.push({
      queryKey: queryKeys.showsWatched(),
      data: data.showsWatched,
    });
  }

  if (data.showsHidden !== undefined) {
    queryCacheEntries.push({
      queryKey: queryKeys.showsHidden(),
      data: data.showsHidden,
    });
  }

  if (data.showsProgressOverview !== undefined) {
    queryCacheEntries.push({
      queryKey: queryKeys.showsProgressOverview(),
      data: data.showsProgressOverview,
    });
  }

  for (const [showId, showProgress] of Object.entries(data.showsProgress ?? {})) {
    const traktId = Number(showId);
    if (!Number.isNaN(traktId) && showProgress !== undefined) {
      queryCacheEntries.push({
        queryKey: queryKeys.showProgress(traktId),
        data: showProgress,
      });
    }
  }

  for (const [tmdbId, tmdbShow] of Object.entries(data.tmdbShows ?? {})) {
    const numericTmdbId = Number(tmdbId);
    if (!Number.isNaN(numericTmdbId) && tmdbShow !== undefined) {
      queryCacheEntries.push({
        queryKey: queryKeys.tmdbShow(numericTmdbId, language),
        data: tmdbShow,
      });
    }
  }

  for (const [seasonId, tmdbSeason] of Object.entries(data.tmdbSeasons ?? {})) {
    const [tmdbIdRaw, seasonNumberRaw] = seasonId.split('-');
    const tmdbId = Number(tmdbIdRaw);
    const seasonNumber = Number(seasonNumberRaw);
    if (!Number.isNaN(tmdbId) && !Number.isNaN(seasonNumber) && tmdbSeason !== undefined) {
      queryCacheEntries.push({
        queryKey: queryKeys.tmdbSeason(tmdbId, seasonNumber),
        data: tmdbSeason,
      });
    }
  }

  for (const [episodeId, tmdbEpisode] of Object.entries(data.tmdbEpisodes ?? {})) {
    const [tmdbIdRaw, seasonNumberRaw, episodeNumberRaw] = episodeId.split('-');
    const tmdbId = Number(tmdbIdRaw);
    const seasonNumber = Number(seasonNumberRaw);
    const episodeNumber = Number(episodeNumberRaw);
    if (
      !Number.isNaN(tmdbId) &&
      !Number.isNaN(seasonNumber) &&
      !Number.isNaN(episodeNumber) &&
      tmdbEpisode !== undefined
    ) {
      queryCacheEntries.push({
        queryKey: queryKeys.tmdbEpisode(tmdbId, seasonNumber, episodeNumber),
        data: tmdbEpisode,
      });
    }
  }

  for (const [showId, translation] of Object.entries(data.showsTranslations ?? {})) {
    const traktId = Number(showId);
    if (!Number.isNaN(traktId) && translation !== undefined) {
      queryCacheEntries.push({
        queryKey: queryKeys.showTranslation(traktId, language),
        data: translation,
      });
    }
  }

  for (const [episodeId, translation] of Object.entries(data.showsEpisodesTranslations ?? {})) {
    const [showIdRaw, seasonNumberRaw, episodeNumberRaw] = episodeId.split('-');
    const traktId = Number(showIdRaw);
    const seasonNumber = Number(seasonNumberRaw);
    const episodeNumber = Number(episodeNumberRaw);
    if (
      !Number.isNaN(traktId) &&
      !Number.isNaN(seasonNumber) &&
      !Number.isNaN(episodeNumber) &&
      translation !== undefined
    ) {
      queryCacheEntries.push({
        queryKey: queryKeys.episodeTranslation(traktId, seasonNumber, episodeNumber, language),
        data: translation,
      });
    }
  }

  const watchlistShowIds = new Set<number>();
  for (const item of data.watchlist ?? []) {
    const traktId = (item as { show?: { ids?: { trakt?: unknown } } } | null)?.show?.ids?.trakt;
    if (typeof traktId === 'number') {
      watchlistShowIds.add(traktId);
    }
  }

  for (const [episodeId, episode] of Object.entries(data.showsEpisodes ?? {})) {
    const [showIdRaw, seasonNumberRaw, episodeNumberRaw] = episodeId.split('-');
    const traktId = Number(showIdRaw);
    const seasonNumber = Number(seasonNumberRaw);
    const episodeNumber = Number(episodeNumberRaw);
    if (
      !Number.isNaN(traktId) &&
      !Number.isNaN(seasonNumber) &&
      !Number.isNaN(episodeNumber) &&
      episode !== undefined
    ) {
      const isWatchlistFirstEpisode =
        seasonNumber === 1 && episodeNumber === 1 && watchlistShowIds.has(traktId);
      queryCacheEntries.push({
        queryKey: queryKeys.episode(traktId, seasonNumber, episodeNumber),
        data: episode,
        ...(isWatchlistFirstEpisode ? { meta: { tier: 1 } } : {}),
      });
    }
  }

  if (data.watchlist !== undefined) {
    queryCacheEntries.push({
      queryKey: queryKeys.watchlist(),
      data: data.watchlist,
    });
  }

  if (data.lists !== undefined) {
    queryCacheEntries.push({
      queryKey: queryKeys.lists(),
      data: data.lists,
    });
  }

  for (const [listIdRaw, items] of Object.entries(data.listItems ?? {})) {
    const listId = Number(listIdRaw);
    if (!Number.isNaN(listId) && items !== undefined) {
      queryCacheEntries.push({
        queryKey: queryKeys.listItems(listId),
        data: items,
      });
    }
  }

  if (queryCacheEntries.length > 0 || data.queryCache !== undefined) {
    await seedQueryCache(page, queryCacheEntries, {
      ...(data.queryCacheBuster !== undefined ? { buster: data.queryCacheBuster } : {}),
    });
  }
}
