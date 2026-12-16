import { expect, test } from '@playwright/test';
import {
  blockExternalTraffic,
  expectLoadedResponsivePoster,
  mockShowPageApi,
  mockTmdb,
  mockTmdbPosterSizes,
  mockTmdbShow,
  mockTrakt,
  pathEquals,
  tmdbImageBaseUrl,
  trackPosterRequestsAndImageWarnings,
} from './helpers/api';
import { seedApp } from './helpers/seed';
import { recordTransitionNames, recordedNames } from './helpers/transitions';
import {
  breakingBad,
  gameOfThrones,
  makeEpisode,
  makeEpisodeFull,
  makeLastActivity,
  makeShowProgress,
  makeTmdbEpisode,
  makeTmdbSeason,
  makeTmdbShow,
  makeTmdbShowSeason,
  makeWatchedShowsSeed,
} from './helpers/fixtures';

const watchedSeed = makeWatchedShowsSeed([
  {
    show: breakingBad,
    completed: 1,
    next: makeEpisode(breakingBad, { season: 1, number: 2, title: 'The Next' }),
  },
  {
    show: gameOfThrones,
    completed: 0,
    aired: 1,
    next: makeEpisode(gameOfThrones, { season: 1, number: 1, title: 'Pilot' }),
  },
]);

test.describe('Shows progress', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await seedApp(page);
  });

  test('shows the empty state for a fresh account', async ({ page }) => {
    await page.goto('/shows/progress');

    await expect(page.getByRole('link', { name: 'Add show to watchlist' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toHaveCount(0);
  });

  test('lists watched shows with their next episode', async ({ page }) => {
    await seedApp(page, watchedSeed);

    await page.goto('/shows/progress');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Game of Thrones' })).toBeVisible();
    await expect(page.getByText('S01E02')).toBeVisible();
    await expect(page.getByText('S01E01')).toBeVisible();
    await expect(page.getByText(/S01E\d{2}/)).toHaveCount(2);
  });

  test('keeps the remaining Episode count after visiting a Show', async ({ page }) => {
    const nextEpisode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'The Next' });
    const progress = makeShowProgress(breakingBad, {
      completed: 1,
      aired: 3,
      nextEpisode,
      lastEpisodeSeason: 1,
      lastEpisodeNumber: 1,
    });
    const seasonEpisodes = [1, 2, 3].map((number) =>
      makeEpisodeFull(breakingBad, { season: 1, number, title: `Episode ${number}` }),
    );

    await seedApp(page, {
      ...makeWatchedShowsSeed([{ show: breakingBad, completed: 1, aired: 3, next: nextEpisode }]),
      tmdbShows: {
        [String(breakingBad.ids.tmdb)]: makeTmdbShow(breakingBad, {
          seasons: [makeTmdbShowSeason(1)],
        }),
      },
    });
    await mockShowPageApi(page, breakingBad, progress);
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { seasons: [makeTmdbShowSeason(1)] }),
    );
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1`), seasonEpisodes);
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2`),
      seasonEpisodes[1],
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1`),
      makeTmdbSeason(breakingBad.ids.tmdb ?? 0, {
        seasonNumber: 1,
        episodes: [makeTmdbEpisode(breakingBad, 1, 2)],
      }),
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/2`),
      makeTmdbEpisode(breakingBad, 1, 2),
    );

    await page.goto('/shows/progress');
    await expect(page.getByText('2 remaining')).toBeVisible();

    await page.locator('t-show-list-item-wrapper a').first().click();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Next episode' })).toBeVisible();

    await page.goBack();

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('2 remaining')).toBeVisible();
  });

  test('requests a w154 poster on 1x desktop via responsive srcset and preserves poster view transitions', async ({
    page,
  }) => {
    const nextEpisode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'The Next' });
    const ep2 = makeEpisodeFull(breakingBad, { season: 1, number: 2, title: 'The Next' });
    const progress = makeShowProgress(breakingBad, {
      completed: 1,
      aired: 2,
      nextEpisode,
      lastEpisodeSeason: 1,
      lastEpisodeNumber: 1,
    });
    const seed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 2, next: nextEpisode },
    ]);
    const posterTmdbShow = makeTmdbShow(breakingBad, { posterPath: '/desktop-poster.jpg' });
    const lastActivity = makeLastActivity();

    await mockTmdbPosterSizes(page);
    await seedApp(page, {
      ...seed,
      showsHidden: [],
      watchlist: [],
      lists: [],
      lastActivity,
      tmdbShows: {
        [String(breakingBad.ids.tmdb)]: posterTmdbShow,
      },
    });
    await mockTrakt(page, pathEquals('/sync/last_activities'), lastActivity);
    await mockTrakt(
      page,
      pathEquals('/oauth/token'),
      {
        access_token: 'e2e-access-token',
        refresh_token: 'e2e-refresh-token',
        expires_in: 7200,
        created_at: Math.floor(Date.now() / 1000),
        token_type: 'Bearer',
      },
      { method: 'POST' },
    );
    await mockShowPageApi(page, breakingBad, progress);
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/people`), { cast: [] });
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2`), ep2);
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1`),
      makeTmdbSeason(breakingBad.ids.tmdb!, { seasonNumber: 1 }),
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/2`),
      makeTmdbEpisode(breakingBad, 1, 2, 'The Next'),
    );
    await mockTmdbShow(page, breakingBad, posterTmdbShow);

    const { posterRequests, ngImageWarnings } = trackPosterRequestsAndImageWarnings(page);
    await recordTransitionNames(page);
    await page.goto('/shows/progress');

    const poster = page.getByRole('img', { name: 'Breaking Bad Poster' });
    await expectLoadedResponsivePoster(poster, {
      posterPath: '/desktop-poster.jpg',
      expectedSize: 'w154',
      expectedWidth: 128,
    });

    expect(posterRequests).toContain(`${tmdbImageBaseUrl}/t/p/w154/desktop-poster.jpg`);
    expect(posterRequests).not.toContain(`${tmdbImageBaseUrl}/t/p/w185/desktop-poster.jpg`);

    await page.getByRole('link', { name: /Breaking Bad/ }).click();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    const transitions = await recordedNames(page);
    expect(transitions.old[0]).toContain(`show-${breakingBad.ids.slug}`);
    expect(transitions.new[0]).toContain(`show-${breakingBad.ids.slug}`);
    expect(ngImageWarnings).toEqual([]);
  });
});
