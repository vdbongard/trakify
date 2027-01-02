import { expect, test, type Page } from '@playwright/test';
import { queryKeys } from '../src/app/core/query/query-keys';
import {
  blockExternalTraffic,
  createResponseGate,
  mockEpisodeHistoryActions,
  mockShowPageApi,
  mockTmdb,
  mockTmdbImageSize,
  mockTmdbPosterSizes,
  mockTmdbShow,
  mockTrakt,
  pathEquals,
  tmdbBaseUrl,
} from './helpers/api';
import {
  breakingBad,
  makeEpisode,
  makeEpisodeFull,
  makeHistoryPlay,
  makeList,
  makeListItem,
  makeShowProgress,
  makeTmdbEpisode,
  makeTmdbSeason,
  makeTmdbShow,
  makeTmdbShowSeason,
  makeWatchedShowsSeed,
  makeWatchlistItem,
} from './helpers/fixtures';
import { readPersistedQueryCache, seedApp } from './helpers/seed';

async function readPersistedShowPosterPath(
  page: Page,
  tmdbId: number,
  language = 'en-US',
): Promise<string | undefined> {
  const persisted = await readPersistedQueryCache(page);
  const showQuery = persisted?.clientState.queries.find(
    (query) =>
      JSON.stringify(query.queryKey) === JSON.stringify(queryKeys.tmdbShow(tmdbId, language)),
  );
  return (showQuery?.state.data as { poster_path?: string } | undefined)?.poster_path;
}

test.describe('TMDB IndexedDB cache and cold-start revalidation', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await mockTmdbPosterSizes(page);
    await mockTmdbImageSize(page, 'w300', 300, 169);
    await mockTmdbImageSize(page, 'original', 1920, 1080);
  });

  test('paints cached TMDB Show poster immediately on reload and swaps in updated poster after background revalidation', async ({
    page,
  }) => {
    const nextEpisode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'The Next' });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 2, next: nextEpisode },
    ]);

    const cachedShow = makeTmdbShow(breakingBad, { posterPath: '/old-poster.jpg' });
    const updatedShow = makeTmdbShow(breakingBad, { posterPath: '/new-poster.jpg' });

    await seedApp(page, {
      showsWatched: watchedSeed.showsWatched,
      showsProgress: watchedSeed.showsProgress,
      showsProgressOverview: watchedSeed.showsProgressOverview,
      showsEpisodes: watchedSeed.showsEpisodes,
    });

    const reloadGate = createResponseGate();
    let tmdbShowRequests = 0;

    await page.route(`${tmdbBaseUrl}/tv/${breakingBad.ids.tmdb}**`, async (route) => {
      tmdbShowRequests += 1;
      if (tmdbShowRequests === 1) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(cachedShow),
        });
        return;
      }

      await reloadGate.wait;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(updatedShow),
      });
    });

    await page.goto('/shows/progress');

    const poster = page.locator('t-show-list-item img').first();
    await expect(poster).toHaveAttribute('src', /\/old-poster\.jpg$/);
    await expect.poll(() => tmdbShowRequests).toBe(1);

    await expect
      .poll(() => readPersistedShowPosterPath(page, breakingBad.ids.tmdb!))
      .toBe('/old-poster.jpg');

    await page.reload();

    await expect(poster).toHaveAttribute('src', /\/old-poster\.jpg$/);
    await expect.poll(() => tmdbShowRequests).toBe(2);

    reloadGate.release();

    await expect(poster).toHaveAttribute('src', /\/new-poster\.jpg$/);

    await expect
      .poll(() => readPersistedShowPosterPath(page, breakingBad.ids.tmdb!))
      .toBe('/new-poster.jpg');
  });

  test('reuses TMDB Show cache across Progress, Show, Season, Episode, Watchlist, and Lists without redundant refetches', async ({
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

    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 2, next: nextEpisode },
    ]);

    await seedApp(page, {
      showsWatched: watchedSeed.showsWatched,
      showsProgress: watchedSeed.showsProgress,
      showsProgressOverview: watchedSeed.showsProgressOverview,
      showsEpisodes: watchedSeed.showsEpisodes,
      watchlist: [makeWatchlistItem(breakingBad, 100)],
      lists: [
        {
          ...makeList(breakingBad),
          name: 'My list',
          ids: { slug: 'my-list', trakt: 11 },
        },
      ],
      listItems: {
        '11': [makeListItem(breakingBad, 1)],
      },
    });

    await mockShowPageApi(page, breakingBad, progress);
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons`), [
      { number: 1, ids: { trakt: 100, tmdb: 100, tvdb: 100, tvrage: 100 } },
    ]);
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1`), [
      episode1,
      episode2,
    ]);
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2`),
      episode2,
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

    let tmdbShowSummaryRequests = 0;
    let tmdbShowDetailRequests = 0;
    await page.route(`${tmdbBaseUrl}/tv/${breakingBad.ids.tmdb}**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === `/3/tv/${breakingBad.ids.tmdb}`) {
        if (url.searchParams.get('append_to_response')) {
          tmdbShowDetailRequests += 1;
        } else {
          tmdbShowSummaryRequests += 1;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(
            makeTmdbShow(breakingBad, {
              posterPath: '/fresh-poster.jpg',
              seasons: [makeTmdbShowSeason(1)],
            }),
          ),
        });
      } else {
        await route.fallback();
      }
    });

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.locator('t-show-list-item img').first()).toHaveAttribute(
      'src',
      /\/fresh-poster\.jpg$/,
    );
    expect(tmdbShowSummaryRequests).toBe(1);
    expect(tmdbShowDetailRequests).toBe(0);

    await page.locator('t-show-list-item-wrapper a').first().click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect.poll(() => tmdbShowDetailRequests).toBe(1);
    expect(tmdbShowSummaryRequests).toBe(1);

    await page.getByRole('link', { name: /Season 1/ }).click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1');
    await expect(page.getByText('The Next')).toBeVisible();

    await page.getByRole('link', { name: /The Next/ }).click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/2');
    await expect(page.getByRole('heading', { name: 'The Next', level: 1 })).toBeVisible();

    await page.getByRole('link', { name: 'Shows' }).click();
    await expect(page).toHaveURL('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.getByRole('tab', { name: 'Watchlist' }).click();
    await expect(page).toHaveURL('/shows/watchlist');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.getByRole('link', { name: 'Lists' }).click();
    await expect(page).toHaveURL(/\/lists/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.getByRole('link', { name: 'Shows' }).click();
    await expect(page).toHaveURL('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.locator('t-show-list-item-wrapper a').first().click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    expect(tmdbShowSummaryRequests).toBe(1);
    expect(tmdbShowDetailRequests).toBe(1);
  });

  test('persists TMDB Show, Season, and Episode in IndexedDB without localStorage writes and reuses Episode across reloads', async ({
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
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 2, next: nextEpisode },
    ]);

    await seedApp(page, {
      showsWatched: watchedSeed.showsWatched,
      showsProgress: watchedSeed.showsProgress,
      showsProgressOverview: watchedSeed.showsProgressOverview,
      showsEpisodes: watchedSeed.showsEpisodes,
    });

    let tmdbEpisodeRequests = 0;

    await mockShowPageApi(page, breakingBad, progress);
    await mockTmdbShow(
      page,
      breakingBad,
      makeTmdbShow(breakingBad, {
        posterPath: '/persisted-poster.jpg',
        seasons: [makeTmdbShowSeason(1)],
      }),
    );
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1`), [
      episode1,
      episode2,
    ]);
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2`),
      episode2,
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1`),
      makeTmdbSeason(breakingBad.ids.tmdb!, {
        seasonNumber: 1,
        episodes: [makeTmdbEpisode(breakingBad, 1, 2, 'The Next', '/persisted-still.jpg')],
      }),
    );
    await page.route(
      `${tmdbBaseUrl}/tv/${breakingBad.ids.tmdb}/season/1/episode/2**`,
      async (route) => {
        tmdbEpisodeRequests += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(
            makeTmdbEpisode(breakingBad, 1, 2, 'The Next', '/persisted-still.jpg'),
          ),
        });
      },
    );

    await page.goto('/shows/s/breaking-bad');
    await expect(page.getByRole('heading', { name: 'Next episode' })).toBeVisible();
    await expect(page.locator('t-episode-still img[alt="Episode still"]')).toHaveAttribute(
      'src',
      /\/persisted-still\.jpg$/,
    );

    await expect
      .poll(async () => {
        const persisted = await readPersistedQueryCache(page);
        return persisted?.clientState.queries.map((query) => JSON.stringify(query.queryKey)) ?? [];
      })
      .toEqual(
        expect.arrayContaining([
          JSON.stringify(queryKeys.tmdbShow(breakingBad.ids.tmdb!, 'en-US')),
          JSON.stringify(queryKeys.tmdbShowDetail(breakingBad.ids.tmdb!, 'en-US')),
          JSON.stringify(queryKeys.tmdbSeason(breakingBad.ids.tmdb!, 1)),
          JSON.stringify(queryKeys.tmdbEpisode(breakingBad.ids.tmdb!, 1, 2)),
        ]),
      );

    const persistedDetail = (await readPersistedQueryCache(page))?.clientState.queries.find(
      (query) =>
        JSON.stringify(query.queryKey) ===
        JSON.stringify(queryKeys.tmdbShowDetail(breakingBad.ids.tmdb!, 'en-US')),
    );
    expect(persistedDetail?.state.data).not.toHaveProperty('poster_path');
    expect(persistedDetail?.state.data).not.toHaveProperty('seasons');

    const legacyTmdbKeys = await page.evaluate(
      (keys) => keys.map((key) => localStorage.getItem(key)),
      ['tmdbShows', 'tmdbSeasons', 'tmdbEpisodes'],
    );
    expect(legacyTmdbKeys).toEqual([null, null, null]);
    expect(tmdbEpisodeRequests).toBe(1);

    await page.goto('/shows/s/breaking-bad/season/1/episode/2');
    await expect(page.locator('t-episode-still img[alt="Episode still"]')).toHaveAttribute(
      'src',
      /\/persisted-still\.jpg$/,
    );
    expect(tmdbEpisodeRequests).toBe(1);

    await page.reload();
    await expect(page.locator('t-episode-still img[alt="Episode still"]')).toHaveAttribute(
      'src',
      /\/persisted-still\.jpg$/,
    );
    expect(tmdbEpisodeRequests).toBe(1);
  });

  test('dedupes History per-Episode artwork and reuses it on the Episode page', async ({
    page,
  }) => {
    const episode = makeEpisodeFull(breakingBad, { season: 1, number: 1, title: 'Pilot' });
    const plays = [
      makeHistoryPlay(breakingBad, {
        id: 100,
        season: 1,
        number: 1,
        title: 'Pilot',
        watchedAt: new Date().toISOString(),
      }),
      makeHistoryPlay(breakingBad, {
        id: 99,
        season: 1,
        number: 1,
        title: 'Pilot',
        watchedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      }),
    ];

    let tmdbEpisodeRequests = 0;

    await seedApp(page);
    await mockTrakt(page, pathEquals('/users/me/history/episodes'), plays);
    await mockShowPageApi(page, breakingBad);
    await mockTrakt(page, pathEquals('/shows/1/seasons/1'), [episode]);
    await mockEpisodeHistoryActions(page);
    await page.route(
      `${tmdbBaseUrl}/tv/${breakingBad.ids.tmdb}/season/1/episode/1**`,
      async (route) => {
        tmdbEpisodeRequests += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeTmdbEpisode(breakingBad, 1, 1, 'Pilot', '/rewatch-still.jpg')),
        });
      },
    );

    await page.goto('/shows/history');
    await expect(page.getByRole('img', { name: 'Pilot' })).toHaveCount(2);
    expect(tmdbEpisodeRequests).toBe(1);

    await page
      .getByRole('link', { name: /S01E01/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/1');
    await expect(page.locator('t-episode-still img[alt="Episode still"]')).toHaveAttribute(
      'src',
      /\/rewatch-still\.jpg$/,
    );
    expect(tmdbEpisodeRequests).toBe(1);
  });
});
