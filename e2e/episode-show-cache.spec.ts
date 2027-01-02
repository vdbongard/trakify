import { expect, test, type Page } from '@playwright/test';
import { queryKeys } from '../src/app/core/query/query-keys';
import {
  blockExternalTraffic,
  mockEpisodeHistoryActions,
  mockTmdb,
  mockTmdbImageSize,
  mockTmdbPosterSizes,
  mockTrakt,
  pathEquals,
  traktBaseUrl,
} from './helpers/api';
import {
  breakingBad,
  defaultConfig,
  gameOfThrones,
  makeEpisode,
  makeEpisodeFull,
  makeLastActivity,
  makeShowProgress,
  makeShowWatched,
  makeTmdbEpisode,
  makeTmdbSeason,
  makeTmdbShow,
  makeTmdbShowSeason,
  makeWatchlistItem,
  theWire,
} from './helpers/fixtures';
import { readPersistedQueryCache, seedApp } from './helpers/seed';

async function readPersistedQueries(
  page: Page,
): Promise<{ key: string; meta?: Record<string, unknown> }[]> {
  const persisted = await readPersistedQueryCache(page);
  return (
    persisted?.clientState.queries.map((query) => ({
      key: JSON.stringify(query.queryKey),
      meta: query.meta as Record<string, unknown> | undefined,
    })) ?? []
  );
}

test.describe('Trakt Episode and Show detail IndexedDB cache', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await mockTmdbPosterSizes(page);
    await mockTmdbImageSize(page, 'w300', 300, 169);
    await mockTmdbImageSize(page, 'original', 1920, 1080);
  });

  test('persists Trakt Show and Episode details in IndexedDB without localStorage writes and reuses them across pages and reloads', async ({
    page,
  }) => {
    const nextEpisode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'The Next' });
    const episode1 = makeEpisodeFull(breakingBad, { season: 1, number: 1, title: 'Pilot' });
    const episode2 = makeEpisodeFull(breakingBad, { season: 1, number: 2, title: 'The Next' });
    const progress = makeShowProgress(breakingBad, {
      completed: 1,
      aired: 2,
      nextEpisode,
      lastEpisodeSeason: 1,
      lastEpisodeNumber: 1,
    });

    await seedApp(page, {
      showsWatched: [makeShowWatched(breakingBad)],
      showsProgress: { [String(breakingBad.ids.trakt)]: progress },
    });

    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/progress/watched`), progress);
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons`), [
      { number: 1, ids: { trakt: 100, tmdb: 100, tvdb: 100, tvrage: 100 } },
    ]);
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1`), [
      episode1,
      episode2,
    ]);
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { seasons: [makeTmdbShowSeason(1)] }),
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1`),
      makeTmdbSeason(breakingBad.ids.tmdb!, {
        seasonNumber: 1,
        episodes: [makeTmdbEpisode(breakingBad, 1, 1), makeTmdbEpisode(breakingBad, 1, 2)],
      }),
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/2`),
      makeTmdbEpisode(breakingBad, 1, 2, 'The Next', '/still.jpg'),
    );
    await mockEpisodeHistoryActions(page);

    let showDetailRequests = 0;
    let episodeDetailRequests = 0;

    await page.route(`${traktBaseUrl}/shows/${breakingBad.ids.slug}`, (route) => {
      showDetailRequests += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(breakingBad),
      });
    });

    await page.route(
      `${traktBaseUrl}/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2**`,
      (route) => {
        episodeDetailRequests += 1;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(episode2),
        });
      },
    );

    await page.goto('/shows/s/breaking-bad');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('The Next')).toBeVisible();
    expect(showDetailRequests).toBe(1);
    expect(episodeDetailRequests).toBe(1);

    await expect
      .poll(() => readPersistedQueries(page))
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: JSON.stringify(queryKeys.show('breaking-bad')) }),
          expect.objectContaining({
            key: JSON.stringify(queryKeys.episode(breakingBad.ids.trakt, 1, 2)),
          }),
        ]),
      );

    const legacyEpisodesStorage = await page.evaluate(
      (key) => localStorage.getItem(key),
      'showsEpisodes',
    );
    expect(legacyEpisodesStorage).toBeNull();

    await page.getByRole('link', { name: /Season 1/ }).click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1');
    await expect(page.getByText('The Next')).toBeVisible();
    expect(showDetailRequests).toBe(1);

    await page.getByRole('link', { name: /The Next/ }).click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/2');
    await expect(page.getByRole('heading', { name: 'The Next', level: 1 })).toBeVisible();
    expect(showDetailRequests).toBe(1);
    expect(episodeDetailRequests).toBe(1);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'The Next', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Breaking Bad' })).toBeVisible();
    expect(showDetailRequests).toBe(1);
    expect(episodeDetailRequests).toBe(1);
  });

  test('pre-fetches Watchlist S1E1 Episodes with Tier 1 retention, skips unaired Shows, and tolerates 404s during Sync', async ({
    page,
  }) => {
    const airedPilot = makeEpisodeFull(breakingBad, {
      season: 1,
      number: 1,
      title: 'Pilot',
      firstAired: '2020-01-15T20:00:00.000Z',
    });
    const timestamp = new Date().toISOString();

    await seedApp(page, {
      config: defaultConfig(),
      showsWatched: [],
    });

    await mockTrakt(page, pathEquals('/sync/last_activities'), makeLastActivity(timestamp));
    await mockTrakt(page, pathEquals('/sync/watched/shows'), []);
    await mockTrakt(page, pathEquals('/users/hidden/progress_watched'), []);
    await mockTrakt(page, pathEquals('/users/me/lists'), []);
    await mockTrakt(page, pathEquals('/sync/progress/watched'), []);
    await mockTrakt(page, pathEquals('/users/me/watchlist/shows'), [
      { ...makeWatchlistItem(breakingBad, 100), show: { ...breakingBad, aired_episodes: 10 } },
      { ...makeWatchlistItem(theWire, 101), show: { ...theWire, aired_episodes: 0 } },
      { ...makeWatchlistItem(gameOfThrones, 102), show: { ...gameOfThrones, aired_episodes: 1 } },
    ]);

    for (const show of [breakingBad, theWire, gameOfThrones]) {
      await mockTmdb(page, pathEquals(`/3/tv/${show.ids.tmdb}`), makeTmdbShow(show));
    }

    let unairedEpisodeRequests = 0;
    await page.route(
      `${traktBaseUrl}/shows/${breakingBad.ids.trakt}/seasons/1/episodes/1**`,
      (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(airedPilot),
        }),
    );
    await page.route(
      `${traktBaseUrl}/shows/${theWire.ids.trakt}/seasons/1/episodes/1**`,
      (route) => {
        unairedEpisodeRequests += 1;
        return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      },
    );
    await page.route(
      `${traktBaseUrl}/shows/${gameOfThrones.ids.trakt}/seasons/1/episodes/1**`,
      (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }),
    );

    await page.goto('/shows/watchlist');

    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole('button', { name: 'Sync all' }).click();

    await expect(page.getByText('Sync complete')).toBeVisible();
    await page.getByRole('link', { name: 'Shows' }).click();
    await page.getByRole('tab', { name: 'Watchlist' }).click();
    await expect(page).toHaveURL(/\/shows\/watchlist$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('S01E01 Pilot')).toBeVisible();
    expect(unairedEpisodeRequests).toBe(0);

    await expect
      .poll(() => readPersistedQueries(page))
      .toEqual(
        expect.arrayContaining([
          {
            key: JSON.stringify(queryKeys.episode(breakingBad.ids.trakt, 1, 1)),
            meta: { persist: true, tier: 1 },
          },
        ]),
      );

    const legacyEpisodesStorage = await page.evaluate(
      (key) => localStorage.getItem(key),
      'showsEpisodes',
    );
    expect(legacyEpisodesStorage).toBeNull();
  });

  test('renders and sorts Progress list Next Episodes from overview data and stored translations when no Episode detail is cached', async ({
    page,
  }) => {
    let episodeDetailRequests = 0;
    await page.route(`${traktBaseUrl}/shows/*/seasons/*/episodes/*`, (route) => {
      if (!route.request().url().includes('/translations/')) {
        episodeDetailRequests += 1;
      }
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    });

    await seedApp(page, {
      config: { ...defaultConfig(), language: 'de-DE' },
      showsWatched: [makeShowWatched(breakingBad), makeShowWatched(theWire)],
      showsProgressOverview: {
        [String(breakingBad.ids.trakt)]: {
          aired: 10,
          completed: 1,
          last_episode: null,
          last_watched_at: '2024-01-01T12:00:00.000Z',
          next_episode: {
            ...makeEpisode(breakingBad, { season: 1, number: 2, title: 'Earlier Ep' }),
            first_aired: '2023-01-10T20:00:00.000Z',
          },
          reset_at: null,
        },
        [String(theWire.ids.trakt)]: {
          aired: 10,
          completed: 1,
          last_episode: null,
          last_watched_at: '2024-01-01T12:00:00.000Z',
          next_episode: {
            ...makeEpisode(theWire, { season: 1, number: 2, title: 'Newer Ep' }),
            first_aired: '2024-06-15T20:00:00.000Z',
          },
          reset_at: null,
        },
      },
      showsEpisodesTranslations: {
        [`${theWire.ids.trakt}-1-2`]: { title: 'Neuere Folge' },
      },
      tmdbShows: {
        [String(breakingBad.ids.tmdb)]: makeTmdbShow(breakingBad),
        [String(theWire.ids.tmdb)]: makeTmdbShow(theWire),
      },
    });
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));
    await mockTmdb(page, pathEquals(`/3/tv/${theWire.ids.tmdb}`), makeTmdbShow(theWire));

    await page.goto('/shows/progress');

    await expect(page.getByRole('heading', { level: 2 })).toHaveText(['The Wire', 'Breaking Bad']);
    await expect(page.locator('t-show-list-item').first()).toContainText('Neuere Folge');
    await expect(page.locator('t-show-list-item').first()).toContainText('15. Jun. 2024');
    await expect(page.locator('t-show-list-item').nth(1)).toContainText('Earlier Ep');
    await expect(page.locator('t-show-list-item').nth(1)).toContainText('10. Jan. 2023');
    expect(episodeDetailRequests).toBe(0);
  });
});
