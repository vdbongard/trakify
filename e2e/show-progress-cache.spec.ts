import { expect, test, type Page } from '@playwright/test';
import { LocalStorage } from '../src/types/Enum';
import { queryKeys } from '../src/app/shared/query-keys';
import {
  blockExternalTraffic,
  mockEpisodeHistoryActions,
  mockTmdb,
  mockTmdbImageSize,
  mockTrakt,
  pathEquals,
  traktBaseUrl,
} from './helpers/api';
import {
  breakingBad,
  gameOfThrones,
  makeEpisode,
  makeEpisodeFull,
  makeShowHidden,
  makeShowProgress,
  makeTmdbEpisode,
  makeTmdbSeason,
  makeTmdbShow,
  makeTmdbShowSeason,
  makeWatchedShowsSeed,
} from './helpers/fixtures';
import { readPersistedQueryCache, seedApp } from './helpers/seed';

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

test.describe('Watched Shows, Hidden Shows, and split Show Progress IndexedDB cache', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await mockTmdbImageSize(page, 'w185', 185, 278);
    await mockTmdbImageSize(page, 'w300', 300, 169);
  });

  test('hydrates Tier 1 watched, hidden, and progress overview from IndexedDB without localStorage writes or extra sync', async ({
    page,
  }) => {
    const nextEpisode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'The Next' });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 3, next: nextEpisode },
      { show: gameOfThrones, completed: 2, aired: 4 },
    ]);

    let syncRequests = 0;
    await page.route(`${traktBaseUrl}/sync/**`, (route) => {
      syncRequests += 1;
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    });

    await seedApp(page, {
      showsWatched: watchedSeed.showsWatched,
      showsHidden: [makeShowHidden(gameOfThrones)],
      showsProgressOverview: watchedSeed.showsProgressOverview,
      showsEpisodes: watchedSeed.showsEpisodes,
      tmdbShows: watchedSeed.tmdbShows,
    });
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${gameOfThrones.ids.tmdb}`),
      makeTmdbShow(gameOfThrones),
    );

    await page.goto('/shows/progress');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('2 remaining')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Game of Thrones' })).toHaveCount(0);
    expect(syncRequests).toBe(0);

    const legacyKeys = await page.evaluate(
      (keys) => keys.map((key) => localStorage.getItem(key)),
      [
        LocalStorage.SHOWS_WATCHED,
        LocalStorage.SHOWS_HIDDEN,
        LocalStorage.SHOWS_PROGRESS,
        LocalStorage.SHOWS_PROGRESS_OVERVIEW,
      ],
    );
    expect(legacyKeys).toEqual([null, null, null, null]);

    await page.reload();

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('2 remaining')).toBeVisible();
    expect(syncRequests).toBe(0);
  });

  test('stores per-Show detail progress separately in IndexedDB, keeps overview compact, and persists optimistic marks across reloads', async ({
    page,
  }) => {
    const nextEpisode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'The Next' });
    const episodeAfterNext = makeEpisodeFull(breakingBad, {
      season: 1,
      number: 3,
      title: 'A New Beginning',
      firstAired: '2020-01-08T20:00:00.000Z',
    });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 3, next: nextEpisode },
    ]);
    const detailProgress = makeShowProgress(breakingBad, {
      completed: 1,
      aired: 3,
      nextEpisode,
      lastEpisodeSeason: 1,
      lastEpisodeNumber: 1,
    });

    await seedApp(page, {
      showsWatched: watchedSeed.showsWatched,
      showsProgressOverview: watchedSeed.showsProgressOverview,
      showsEpisodes: {
        ...watchedSeed.showsEpisodes,
        [`${breakingBad.ids.trakt}-1-2`]: makeEpisodeFull(breakingBad, {
          season: 1,
          number: 2,
          title: 'The Next',
          firstAired: '2020-01-01T20:00:00.000Z',
        }),
        [`${breakingBad.ids.trakt}-1-3`]: episodeAfterNext,
      },
      tmdbShows: {
        [String(breakingBad.ids.tmdb)]: makeTmdbShow(breakingBad, {
          seasons: [makeTmdbShowSeason(1)],
        }),
      },
      tmdbSeasons: {
        [`${breakingBad.ids.tmdb}-1`]: makeTmdbSeason(breakingBad.ids.tmdb ?? 0, {
          seasonNumber: 1,
          episodes: [
            makeTmdbEpisode(breakingBad, 1, 2, 'The Next'),
            makeTmdbEpisode(breakingBad, 1, 3, 'A New Beginning'),
          ],
        }),
      },
      tmdbEpisodes: {
        [`${breakingBad.ids.tmdb}-1-2`]: makeTmdbEpisode(breakingBad, 1, 2, 'The Next'),
        [`${breakingBad.ids.tmdb}-1-3`]: makeTmdbEpisode(breakingBad, 1, 3, 'A New Beginning'),
      },
    });

    let detailRequests = 0;
    await page.route(`${traktBaseUrl}/shows/${breakingBad.ids.trakt}/progress/watched`, (route) => {
      detailRequests += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(detailProgress),
      });
    });
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.slug}`), breakingBad);
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/people`), { cast: [] });
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1`), [
      makeEpisodeFull(breakingBad, { season: 1, number: 1, title: 'Pilot' }),
      makeEpisodeFull(breakingBad, { season: 1, number: 2, title: 'The Next' }),
      episodeAfterNext,
    ]);
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { seasons: [makeTmdbShowSeason(1)] }),
    );
    mockEpisodeHistoryActions(page);

    await page.goto(`/shows/s/${breakingBad.ids.slug}`);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('The Next')).toBeVisible();
    expect(detailRequests).toBe(1);

    await expect
      .poll(async () => {
        const persistedDetail = await readPersistedQuery<{ seasons?: unknown[] }>(
          page,
          queryKeys.showProgress(breakingBad.ids.trakt),
        );
        return persistedDetail?.seasons?.length;
      })
      .toBe(1);

    const persistedOverviewBeforeMark = await readPersistedQuery<
      Record<string, Record<string, unknown>>
    >(page, queryKeys.showsProgressOverview());
    expect(
      persistedOverviewBeforeMark?.[String(breakingBad.ids.trakt)]?.['seasons'],
    ).toBeUndefined();

    await page.getByRole('button', { name: 'Mark as seen' }).click();
    await expect(page.getByText('A New Beginning')).toBeVisible();

    await expect
      .poll(async () => {
        const persistedOverview = await readPersistedQuery<Record<string, { completed?: number }>>(
          page,
          queryKeys.showsProgressOverview(),
        );
        const persistedDetail = await readPersistedQuery<{ completed?: number }>(
          page,
          queryKeys.showProgress(breakingBad.ids.trakt),
        );
        return {
          overviewCompleted: persistedOverview?.[String(breakingBad.ids.trakt)]?.completed,
          detailCompleted: persistedDetail?.completed,
        };
      })
      .toEqual({ overviewCompleted: 2, detailCompleted: 2 });

    await page.reload();

    await expect(page.getByText('A New Beginning')).toBeVisible();
    expect(detailRequests).toBe(1);
  });
});
