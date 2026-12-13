import { expect, test, type Page } from '@playwright/test';
import { HISTORY_PAGE_SIZE } from '../src/app/shared/constants';
import { queryKeys } from '../src/app/shared/query-keys';
import { LEGACY_SERVER_CACHE_STORAGE_KEYS } from '../src/app/shared/query-persistence';
import { LocalStorage } from '../src/types/Enum';
import {
  blockExternalTraffic,
  mockTmdb,
  mockTmdbImageSize,
  mockTrakt,
  pathEquals,
  traktBaseUrl,
} from './helpers/api';
import {
  breakingBad,
  defaultConfig,
  gameOfThrones,
  makeEpisode,
  makeHistoryPlay,
  makeLastActivity,
  makeTmdbShow,
  makeWatchedShowsSeed,
  type Stats,
} from './helpers/fixtures';
import { AUTH_STORAGE_KEYS, readPersistedQueryCache, seedApp } from './helpers/seed';

async function readPersistedQuery<T>(
  page: Page,
  queryKey: readonly unknown[],
): Promise<T | undefined> {
  const persisted = await readPersistedQueryCache(page);
  const keyJson = JSON.stringify(queryKey);
  const match = persisted?.clientState.queries.find(
    (query) => JSON.stringify(query.queryKey) === keyJson,
  );
  return match?.state.data as T | undefined;
}

test.describe('Sync hydration, Tier 1 stats/history persistence, and legacy localStorage upgrade', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await mockTmdbImageSize(page, 'w185', 185, 278);
    await mockTmdbImageSize(page, 'w300', 300, 169);
  });

  test('hydrates an empty library from IndexedDB on reload without triggering redundant Sync', async ({
    page,
  }) => {
    let syncRequests = 0;
    await page.route(`${traktBaseUrl}/sync/**`, (route) => {
      syncRequests += 1;
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    });

    await seedApp(page, {
      showsWatched: [],
      lastActivity: makeLastActivity('2026-05-01T10:00:00.000Z'),
    });

    await page.goto('/shows/progress');
    await expect(page.getByText('No shows to display.')).toBeVisible();
    await page.waitForTimeout(250);
    expect(syncRequests).toBe(0);

    await page.reload();
    await expect(page.getByText('No shows to display.')).toBeVisible();
    await page.waitForTimeout(250);
    expect(syncRequests).toBe(0);

    const legacyMarkers = await page.evaluate(() => [
      localStorage.getItem('lastActivity'),
      localStorage.getItem('syncStoreVersion'),
    ]);
    expect(legacyMarkers).toEqual([null, null]);
  });

  test('cleans up legacy localStorage keys on upgrade, preserves OAuth/config/favorites, and runs one automatic Sync', async ({
    page,
  }) => {
    const timestamp = '2026-05-04T12:00:00.000Z';
    const nextEpisode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'Cat in the Bag' });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 3, next: nextEpisode },
    ]);

    let lastActivityRequests = 0;
    await page.route(`${traktBaseUrl}/sync/last_activities`, (route) => {
      lastActivityRequests += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeLastActivity(timestamp)),
      });
    });
    await page.route(`${traktBaseUrl}/sync/watched/shows**`, (route) => {
      const url = new URL(route.request().url());
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(url.searchParams.get('page') === '1' ? watchedSeed.showsWatched : []),
      });
    });
    await mockTrakt(page, pathEquals('/users/hidden/progress_watched'), []);
    await mockTrakt(page, pathEquals('/users/me/watchlist/shows'), []);
    await mockTrakt(page, pathEquals('/users/me/lists'), []);
    await page.route(`${traktBaseUrl}/sync/progress/watched**`, (route) => {
      const url = new URL(route.request().url());
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          url.searchParams.get('page') === '1'
            ? [
                {
                  show: breakingBad,
                  progress: watchedSeed.showsProgressOverview[String(breakingBad.ids.trakt)],
                },
              ]
            : [],
        ),
      });
    });
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));

    await page.addInitScript(
      ({ auth, legacyKeys, config, favorites }) => {
        if (sessionStorage.getItem('__upgrade_seeded__')) return;
        sessionStorage.setItem('__upgrade_seeded__', '1');

        for (const [key, value] of Object.entries(auth)) {
          localStorage.setItem(key, value);
        }
        localStorage.setItem('config', JSON.stringify(config));
        localStorage.setItem('favorites', JSON.stringify(favorites));
        for (const key of legacyKeys) {
          localStorage.setItem(key, JSON.stringify({ legacy: key }));
        }
      },
      {
        auth: AUTH_STORAGE_KEYS,
        legacyKeys: [...LEGACY_SERVER_CACHE_STORAGE_KEYS],
        config: defaultConfig(),
        favorites: [breakingBad.ids.trakt],
      },
    );

    await page.goto('/shows/progress');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('2 remaining')).toBeVisible();
    expect(lastActivityRequests).toBe(1);

    const storageSnapshot = await page.evaluate(
      ({ legacyKeys, favoritesKey, configKey }) => ({
        legacyValues: legacyKeys.map((key) => localStorage.getItem(key)),
        accessToken: localStorage.getItem('access_token'),
        favorites: localStorage.getItem(favoritesKey),
        config: localStorage.getItem(configKey),
      }),
      {
        legacyKeys: [...LEGACY_SERVER_CACHE_STORAGE_KEYS],
        favoritesKey: LocalStorage.FAVORITES,
        configKey: LocalStorage.CONFIG,
      },
    );
    expect(storageSnapshot.legacyValues).toEqual(LEGACY_SERVER_CACHE_STORAGE_KEYS.map(() => null));
    expect(storageSnapshot.accessToken).toBe(AUTH_STORAGE_KEYS['access_token']);
    expect(storageSnapshot.favorites).toBe(JSON.stringify([breakingBad.ids.trakt]));
    expect(storageSnapshot.config).not.toBeNull();

    await expect
      .poll(() => readPersistedQuery<{ all?: string }>(page, queryKeys.lastActivity()))
      .toMatchObject({ all: timestamp });

    await page.reload();

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await page.waitForTimeout(250);
    expect(lastActivityRequests).toBe(1);
  });

  test('persists Statistics in Tier 1 IndexedDB across reload without re-fetching /users/me/stats', async ({
    page,
  }) => {
    const stats: Stats = {
      movies: { plays: 0, watched: 0, minutes: 0, collected: 0, ratings: 0, comments: 0 },
      shows: { watched: 1, collected: 0, ratings: 0, comments: 0 },
      seasons: { ratings: 0, comments: 0 },
      episodes: { plays: 10, watched: 10, minutes: 1440, collected: 0, ratings: 0, comments: 0 },
      network: { friends: 0, followers: 0, following: 0 },
      ratings: {
        total: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0 },
      },
    };
    const watchedSeed = makeWatchedShowsSeed([{ show: breakingBad }]);

    let statsRequests = 0;
    await page.route(`${traktBaseUrl}/users/me/stats`, (route) => {
      statsRequests += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(stats),
      });
    });

    await seedApp(page, watchedSeed);

    await page.goto('/statistics');
    await expect(page.getByText('1 day')).toBeVisible();
    expect(statsRequests).toBe(1);

    await expect
      .poll(() => readPersistedQuery<Stats>(page, queryKeys.stats()))
      .toMatchObject({ episodes: { minutes: 1440 } });

    await page.reload();

    await expect(page.getByText('1 day')).toBeVisible();
    await page.waitForTimeout(200);
    expect(statsRequests).toBe(1);
  });

  test('persists only History page 1 in IndexedDB when scrolled past page 1 and restores page 1 on reload', async ({
    page,
  }) => {
    const page1Plays = Array.from({ length: HISTORY_PAGE_SIZE }, (_, index) =>
      makeHistoryPlay(breakingBad, {
        id: 1000 - index,
        season: 1,
        number: index + 1,
        title: `Page1 Ep ${index + 1}`,
        watchedAt: new Date(Date.UTC(2026, 4, 10, 12, 0, HISTORY_PAGE_SIZE - index)).toISOString(),
      }),
    );
    const page2Plays = [
      makeHistoryPlay(gameOfThrones, {
        id: 50,
        season: 1,
        number: 1,
        title: 'Page2 Winter Is Coming',
        watchedAt: new Date(Date.UTC(2026, 4, 9, 12, 0, 0)).toISOString(),
      }),
    ];

    let page1Requests = 0;
    let page2Requests = 0;
    await page.route(`${traktBaseUrl}/users/me/history/episodes**`, (route) => {
      const url = new URL(route.request().url());
      const pageParam = url.searchParams.get('page');
      if (pageParam === '2') {
        page2Requests += 1;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(page2Plays),
        });
      }
      page1Requests += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(page1Plays),
      });
    });

    await seedApp(page, {
      showsWatched: [],
      lastActivity: makeLastActivity('2026-05-10T12:00:00.000Z'),
    });

    await page.goto('/shows/history');
    await expect(page.getByText('S01E01 Page1 Ep 1', { exact: true })).toBeVisible();
    expect(page1Requests).toBe(1);

    await page.locator('.page-sentinel').scrollIntoViewIfNeeded();
    await expect(page.getByText('S01E01 Page2 Winter Is Coming', { exact: true })).toBeVisible();
    expect(page2Requests).toBe(1);

    await expect
      .poll(async () => {
        const persisted = await readPersistedQuery<{
          pages: unknown[][];
          pageParams: number[];
        }>(page, queryKeys.history());
        return persisted
          ? { pageCount: persisted.pages.length, pageParams: persisted.pageParams }
          : null;
      })
      .toEqual({ pageCount: 1, pageParams: [1] });

    await page.reload();

    await expect(page.getByText('S01E01 Page1 Ep 1', { exact: true })).toBeVisible();
    await expect(page.getByText('S01E01 Page2 Winter Is Coming', { exact: true })).toHaveCount(0);
    expect(page1Requests).toBe(1);
  });

  test('shows loading spinner instead of empty state on list pages while initial post-login sync is in progress', async ({
    page,
  }) => {
    const timestamp = '2026-05-04T12:00:00.000Z';
    const nextEpisode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'Cat in the Bag' });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 3, next: nextEpisode },
    ]);

    let releaseLastActivity!: () => void;
    const lastActivityGate = new Promise<void>((resolve) => {
      releaseLastActivity = resolve;
    });
    let releaseWatchedShows!: () => void;
    const watchedShowsGate = new Promise<void>((resolve) => {
      releaseWatchedShows = resolve;
    });

    await page.route(`${traktBaseUrl}/sync/last_activities`, async (route) => {
      await lastActivityGate;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeLastActivity(timestamp)),
      });
    });
    await page.route(`${traktBaseUrl}/sync/watched/shows**`, async (route) => {
      await watchedShowsGate;
      const url = new URL(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(url.searchParams.get('page') === '1' ? watchedSeed.showsWatched : []),
      });
    });
    await mockTrakt(page, pathEquals('/users/hidden/progress_watched'), []);
    await mockTrakt(page, pathEquals('/users/me/watchlist/shows'), []);
    await mockTrakt(page, pathEquals('/users/me/lists'), []);
    await page.route(`${traktBaseUrl}/sync/progress/watched**`, (route) => {
      const url = new URL(route.request().url());
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          url.searchParams.get('page') === '1'
            ? [
                {
                  show: breakingBad,
                  progress: watchedSeed.showsProgressOverview[String(breakingBad.ids.trakt)],
                },
              ]
            : [],
        ),
      });
    });
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));

    await page.addInitScript(
      ({ auth, config }) => {
        for (const [key, value] of Object.entries(auth)) {
          localStorage.setItem(key, value);
        }
        localStorage.setItem('config', JSON.stringify(config));
      },
      {
        auth: AUTH_STORAGE_KEYS,
        config: {
          ...defaultConfig(),
          lastFetchedAt: {
            ...defaultConfig().lastFetchedAt,
            sync: null,
          },
        },
      },
    );

    await page.goto('/shows/progress');

    // During pre-sync delay and in-flight /sync/last_activities, show spinner instead of empty state.
    await expect(page.locator('t-shows-page t-spinner')).toBeAttached();
    await expect(page.getByText('No shows to display.')).toHaveCount(0);
    await page.waitForTimeout(200);
    await expect(page.locator('t-shows-page t-spinner')).toBeAttached();
    await expect(page.getByText('No shows to display.')).toHaveCount(0);

    releaseLastActivity();
    await page.waitForTimeout(100);

    // While /sync/watched/shows is still in-flight, keep showing the spinner.
    await expect(page.locator('t-shows-page t-spinner')).toBeAttached();
    await expect(page.getByText('No shows to display.')).toHaveCount(0);

    releaseWatchedShows();

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('No shows to display.')).toHaveCount(0);
  });
});
