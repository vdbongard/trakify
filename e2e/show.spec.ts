import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  blockExternalTraffic,
  createResponseGate,
  mockEpisodeHistoryActions,
  mockFirstEpisode,
  mockShowPageApi,
  mockTmdb,
  mockTmdbImageSize,
  mockTmdbPosterSizes,
  mockTmdbShow,
  mockTrakt,
  mockWatchlistAdd,
  mockWatchlistRemove,
  pathEquals,
  tmdbBaseUrl,
} from './helpers/api';
import { seedApp } from './helpers/seed';
import {
  probeOverlayDuringViewTransition,
  readOverlayTransitionProbe,
  recordedNames,
  recordTransitionNames,
  stretchStillTransition,
  STILL_TRANSITION_NAME,
} from './helpers/transitions';
import {
  breakingBad,
  makeEpisode,
  makeEpisodeFull,
  makeShowProgress,
  makeTmdbEpisode,
  makeTmdbSeason,
  makeTmdbShow,
  makeTmdbShowSeason,
  makeWatchedShowsSeed,
  makeWatchlistItem,
  type Episode,
} from './helpers/fixtures';

const nextEpisode: Episode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'The Next' });

const watchedSeed = {
  ...makeWatchedShowsSeed([{ show: breakingBad, completed: 1, next: nextEpisode }]),
  tmdbEpisodes: {
    [`${breakingBad.ids.tmdb}-1-2`]: makeTmdbEpisode(breakingBad, 1, 2),
  },
};

const episodeAfterNext: Episode = makeEpisode(breakingBad, {
  season: 1,
  number: 3,
  title: 'A New Beginning',
});
const lastAiredEpisode: Episode = makeEpisode(breakingBad, {
  season: 1,
  number: 2,
  title: 'The Last Aired',
});
const seenFlowSeedBase = makeWatchedShowsSeed([
  { show: breakingBad, completed: 1, next: nextEpisode },
]);
const seenFlowSeed = {
  ...seenFlowSeedBase,
  showsEpisodes: {
    ...seenFlowSeedBase.showsEpisodes,
    [`${breakingBad.ids.trakt}-1-2`]: makeEpisodeFull(breakingBad, {
      season: 1,
      number: 2,
      title: 'The Next',
      firstAired: '2020-01-01T20:00:00.000Z',
    }),
    [`${breakingBad.ids.trakt}-1-3`]: makeEpisodeFull(breakingBad, {
      season: 1,
      number: 3,
      title: episodeAfterNext.title ?? 'A New Beginning',
      firstAired: '2020-01-08T20:00:00.000Z',
    }),
  },
  tmdbEpisodes: {
    [`${breakingBad.ids.tmdb}-1-2`]: makeTmdbEpisode(breakingBad, 1, 2),
    [`${breakingBad.ids.tmdb}-1-3`]: makeTmdbEpisode(breakingBad, 1, 3),
  },
  tmdbSeasons: {
    [`${breakingBad.ids.tmdb}-1`]: makeTmdbSeason(breakingBad.ids.tmdb ?? 0, {
      seasonNumber: 1,
      episodes: [makeTmdbEpisode(breakingBad, 1, 2), makeTmdbEpisode(breakingBad, 1, 3)],
    }),
  },
};

test.describe('Show page', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
  });

  async function mockEpisodeStill(
    page: Page,
    stillPath: string | null = '/still.jpg',
  ): Promise<void> {
    await seedApp(page, {
      ...watchedSeed,
      tmdbEpisodes: {
        [`${breakingBad.ids.tmdb}-1-2`]: makeTmdbEpisode(breakingBad, 1, 2, 'The Next', stillPath),
      },
      tmdbSeasons: {
        [`${breakingBad.ids.tmdb}-1`]: makeTmdbSeason(breakingBad.ids.tmdb ?? 0, {
          seasonNumber: 1,
          episodes: [makeTmdbEpisode(breakingBad, 1, 2, 'The Next', stillPath)],
        }),
      },
    });
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, {
        completed: 1,
        nextEpisode,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
    );
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1`), [
      makeEpisodeFull(breakingBad, { season: 1, number: 2, title: 'The Next' }),
    ]);
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2`),
      makeEpisodeFull(breakingBad, { season: 1, number: 2, title: 'The Next' }),
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/2`),
      makeTmdbEpisode(breakingBad, 1, 2, 'The Next', stillPath),
    );
    await mockTmdbImageSize(page, 'original', 1920, 1080);
    await mockTmdbImageSize(page, 'w300', 300, 169);
  }

  test('shows the show header and the next episode', async ({ page }) => {
    await seedApp(page, watchedSeed);
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, {
        completed: 1,
        nextEpisode: nextEpisode,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
    );

    await page.goto('/shows/s/breaking-bad');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Next episode' })).toBeVisible();
    await expect(page.getByText('The Next')).toBeVisible();
  });

  test('keeps the show header fallback poster at a 2:3 aspect ratio across viewport resizes', async ({
    page,
  }) => {
    const overview =
      'Father and son Kratos and Atreus embark on a journey to spread the ashes of their wife and mother, Faye. ' +
      'Through their adventures, Kratos tries to teach his son to be a better god, while Atreus tries to teach his father how to be a better human.';
    const tmdbShowWithoutPoster = {
      ...makeTmdbShow(breakingBad, { posterPath: null }),
      overview,
    };

    await seedApp(page, {
      ...watchedSeed,
      tmdbShows: {
        [String(breakingBad.ids.tmdb)]: tmdbShowWithoutPoster,
      },
    });
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, {
        completed: 1,
        nextEpisode,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
    );
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), tmdbShowWithoutPoster);

    const measurePoster = (): Promise<{
      width: number;
      height: number;
      frameRatio: number;
      imageRatio: number;
    }> =>
      page.evaluate(() => {
        const frame = document.querySelector('t-show-header .poster-frame') as HTMLElement;
        const image = document.querySelector('t-show-header img.artwork-image') as HTMLImageElement;
        const frameRect = frame.getBoundingClientRect();
        const imageRect = image.getBoundingClientRect();
        return {
          width: frameRect.width,
          height: frameRect.height,
          frameRatio: frameRect.width / frameRect.height,
          imageRatio: imageRect.width / imageRect.height,
        };
      });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/shows/s/breaking-bad');

    const fallbackImage = page.locator('t-show-header img.artwork-image[src="/poster.png"]');
    await expect(fallbackImage).toBeVisible();

    const mobile = await measurePoster();
    expect(mobile.width).toBeGreaterThan(0);
    expect(mobile.frameRatio).toBeCloseTo(2 / 3, 2);
    expect(mobile.imageRatio).toBeCloseTo(2 / 3, 2);

    await page.setViewportSize({ width: 800, height: 800 });
    await expect.poll(async () => (await measurePoster()).width).toBeGreaterThan(mobile.width);

    const desktop = await measurePoster();
    expect(desktop.frameRatio).toBeCloseTo(2 / 3, 2);
    expect(desktop.imageRatio).toBeCloseTo(2 / 3, 2);
  });

  test('paints the next episode section immediately from cached progress without shifting seasons while episode details load', async ({
    page,
  }) => {
    const bulkSyncSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 10, next: nextEpisode },
    ]);
    const showWithSeason = makeTmdbShow(breakingBad, {
      seasons: [makeTmdbShowSeason(1)],
    });
    await seedApp(page, {
      showsWatched: bulkSyncSeed.showsWatched,
      showsProgressOverview: bulkSyncSeed.showsProgressOverview,
      tmdbShows: { [String(breakingBad.ids.tmdb)]: showWithSeason },
    });

    const progressGate = createResponseGate();
    const episodeGate = createResponseGate();
    const tmdbEpisodeGate = createResponseGate();

    await mockShowPageApi(page, breakingBad);
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...showWithSeason,
      aggregate_credits: { cast: [] },
    });
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/progress/watched`),
      makeShowProgress(breakingBad, {
        completed: 1,
        aired: 10,
        nextEpisode,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
      { gate: progressGate.wait },
    );
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2`),
      {
        ...makeEpisodeFull(breakingBad, {
          season: 1,
          number: 2,
          title: 'The Next',
          firstAired: '2020-01-01T20:00:00.000Z',
        }),
        overview:
          'Walter and Jesse face the immediate fallout of their first cook while trying to keep their secret intact.',
      },
      { gate: episodeGate.wait },
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/2`),
      makeTmdbEpisode(breakingBad, 1, 2, 'The Next', '/next-still.jpg'),
      { gate: tmdbEpisodeGate.wait },
    );
    await mockTmdbImageSize(page, 'w780', 780, 439);

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await page.locator('t-show-list-item-wrapper a').first().click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');

    // Next episode renders on initial paint while progress, episode detail, and still are gated.
    await expect(
      page.getByRole('heading', { name: /Next episode\s*·\s*9 remaining/ }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /S01E02\s+The Next/ })).toBeVisible();
    await expect(
      page.locator('t-show-next-episode t-episode-still div.artwork-placeholder'),
    ).toBeVisible();
    await expect(page.locator('t-show-next-episode img[src="/still.png"]')).toHaveCount(0);
    await expect(page.getByText('No episode description.')).toHaveCount(0);

    const seasonsTopBefore = await page
      .locator('t-show-seasons')
      .evaluate((element) => Math.round(element.getBoundingClientRect().top));

    progressGate.release();
    episodeGate.release();
    tmdbEpisodeGate.release();

    await expect(page.getByText(/Walter and Jesse face the immediate fallout/)).toBeVisible();
    await expect(page.locator('t-show-next-episode img[alt="Episode still"]')).toBeVisible();

    const seasonsTopAfter = await page
      .locator('t-show-seasons')
      .evaluate((element) => Math.round(element.getBoundingClientRect().top));

    // Before this fix, the ~700px Next episode section popped in and shifted Seasons down by ~700px.
    expect(Math.abs(seasonsTopAfter - seasonsTopBefore)).toBeLessThanOrEqual(48);
  });

  test('paints the next episode section immediately for an unstarted show when the library cache is synced', async ({
    page,
  }) => {
    const showWithSeason = makeTmdbShow(breakingBad, {
      seasons: [makeTmdbShowSeason(1)],
    });
    await seedApp(page, {
      showsWatched: [],
      showsProgressOverview: {},
      tmdbShows: { [String(breakingBad.ids.tmdb)]: showWithSeason },
    });

    const progressGate = createResponseGate();
    const episodeGate = createResponseGate();
    const tmdbEpisodeGate = createResponseGate();

    await mockShowPageApi(page, breakingBad);
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...showWithSeason,
      aggregate_credits: { cast: [] },
    });
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/progress/watched`),
      makeShowProgress(breakingBad, {
        completed: 0,
        aired: 10,
        nextEpisode: makeEpisode(breakingBad, { season: 1, number: 1, title: 'Pilot' }),
      }),
      { gate: progressGate.wait },
    );
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/1`),
      makeEpisodeFull(breakingBad, {
        season: 1,
        number: 1,
        title: 'Pilot',
        firstAired: '2008-01-20T20:00:00.000Z',
      }),
      { gate: episodeGate.wait },
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/1`),
      makeTmdbEpisode(breakingBad, 1, 1, 'Pilot', '/pilot-still.jpg'),
      { gate: tmdbEpisodeGate.wait },
    );
    await mockTmdbImageSize(page, 'w780', 780, 439);

    await page.goto('/shows/s/breaking-bad');

    await expect(page.getByRole('heading', { name: /Next episode/ })).toBeVisible();
    await expect(
      page.locator('t-show-next-episode t-episode-still div.artwork-placeholder'),
    ).toBeVisible();
    await expect(page.locator('t-show-next-episode img[src="/still.png"]')).toHaveCount(0);

    const seasonsTopBefore = await page
      .locator('t-show-seasons')
      .evaluate((element) => Math.round(element.getBoundingClientRect().top));

    progressGate.release();
    episodeGate.release();
    tmdbEpisodeGate.release();

    await expect(page.getByRole('link', { name: /S01E01\s+Pilot/ })).toBeVisible();
    await expect(page.locator('t-show-next-episode img[alt="Episode still"]')).toBeVisible();

    const seasonsTopAfter = await page
      .locator('t-show-seasons')
      .evaluate((element) => Math.round(element.getBoundingClientRect().top));

    expect(Math.abs(seasonsTopAfter - seasonsTopBefore)).toBeLessThanOrEqual(48);
  });

  test('renders the Add to watchlist button immediately when opening an unstarted show from the weekly shows list', async ({
    page,
  }) => {
    const showWithSeason = makeTmdbShow(breakingBad, {
      seasons: [makeTmdbShowSeason(1)],
    });
    await seedApp(page, {
      showsWatched: [],
      showsProgressOverview: {},
      watchlist: [],
    });

    const progressGate = createResponseGate();

    await mockTrakt(page, pathEquals('/shows/watched/weekly'), [
      { watcher_count: 100, play_count: 500, collected_count: 50, show: breakingBad },
    ]);
    await mockShowPageApi(page, breakingBad);
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...showWithSeason,
      aggregate_credits: { cast: [] },
    });
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/progress/watched`),
      makeShowProgress(breakingBad, {
        completed: 0,
        aired: 10,
        nextEpisode: makeEpisode(breakingBad, { season: 1, number: 1, title: 'Pilot' }),
      }),
      { gate: progressGate.wait },
    );

    await page.goto('/shows/add-show');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.locator('t-show-list-item-wrapper a').first().click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');

    // Add to watchlist is visible immediately while show progress is still gated.
    await expect(page.getByRole('button', { name: 'Add to watchlist' })).toBeVisible();

    progressGate.release();
    await expect(page.getByRole('button', { name: 'Add to watchlist' })).toBeVisible();
  });

  test('does not shift Details or Next episode when cast loads for a new show opened from discovery', async ({
    browser,
    baseURL,
  }) => {
    const classicBrowser = await browser.browserType().launch({
      ignoreDefaultArgs: ['--hide-scrollbars'],
    });
    const context = await classicBrowser.newContext({ baseURL });
    const page = await context.newPage();

    try {
      await blockExternalTraffic(page);
      const tmdbSummary = {
        ...makeTmdbShow(breakingBad, {
          posterPath: '/bb-poster.jpg',
          seasons: [makeTmdbShowSeason(1)],
        }),
        number_of_episodes: 8,
        first_air_date: '2027-01-06',
        genres: [
          { id: 80, name: 'Crime' },
          { id: 18, name: 'Drama' },
        ],
        created_by: [
          { id: 77, credit_id: 'creator-77', name: 'George Kay', gender: 2, profile_path: null },
        ],
      };
      const cast = Array.from({ length: 12 }, (_, index) => {
        const number = index + 1;
        return {
          adult: false,
          gender: 2,
          id: 6000 + number,
          known_for_department: 'Acting',
          name: `Actor ${number}`,
          original_name: `Actor ${number}`,
          popularity: 100 - number,
          profile_path: `/actor-${number}.jpg`,
          roles: [
            { credit_id: `role-${number}`, character: `Character ${number}`, episode_count: 8 },
          ],
          total_episode_count: 8,
          order: index,
        };
      });

      await seedApp(page, {
        showsWatched: [],
        showsProgressOverview: {},
        watchlist: [],
      });
      await mockTmdbPosterSizes(page);
      await mockTrakt(page, pathEquals('/shows/watched/weekly'), [
        { watcher_count: 100, play_count: 500, collected_count: 50, show: breakingBad },
      ]);
      await mockShowPageApi(page, breakingBad);

      const detailGate = createResponseGate();
      const progressGate = createResponseGate();
      const episodeGate = createResponseGate();
      const tmdbEpisodeGate = createResponseGate();

      await page.route(`${tmdbBaseUrl}/tv/${breakingBad.ids.tmdb}**`, async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname !== `/3/tv/${breakingBad.ids.tmdb}`) {
          await route.fallback();
          return;
        }
        if (
          url.searchParams.get('append_to_response') === 'videos,external_ids,aggregate_credits'
        ) {
          await detailGate.wait;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              ...tmdbSummary,
              aggregate_credits: { cast },
              videos: { results: [] },
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(tmdbSummary),
        });
      });
      await mockTrakt(
        page,
        pathEquals(`/shows/${breakingBad.ids.trakt}/progress/watched`),
        makeShowProgress(breakingBad, {
          completed: 0,
          aired: 0,
          nextEpisode: null,
        }),
        { gate: progressGate.wait },
      );
      await mockTrakt(
        page,
        pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/1`),
        makeEpisodeFull(breakingBad, {
          season: 1,
          number: 1,
          title: 'Episode 1',
          firstAired: '2027-01-06T00:00:00.000Z',
        }),
        { gate: episodeGate.wait },
      );
      await mockTmdb(
        page,
        pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/1`),
        makeTmdbEpisode(breakingBad, 1, 1, 'Episode 1', '/ep1-still.jpg'),
        { gate: tmdbEpisodeGate.wait },
      );
      await mockTmdbImageSize(page, 'w780', 780, 439);

      await page.goto('/shows/add-show');
      await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
      await page.locator('t-show-list-item-wrapper a').first().click();
      await expect(page).toHaveURL('/shows/s/breaking-bad');

      const detailsHeading = page.getByRole('heading', { name: 'Details' });
      const nextEpisodeHeading = page.getByRole('heading', { name: /Next episode/ });
      await expect(detailsHeading).toBeVisible();
      await expect(nextEpisodeHeading).toBeVisible();

      const readPositions = (): Promise<{
        detailsTop: number;
        nextEpisodeTop: number;
        castTrackHeight: number;
        scrollbarHeight: number;
      }> =>
        page.evaluate(() => {
          const details = document.querySelector('t-show-details h2') as HTMLElement;
          const nextEpisode = document.querySelector('t-show-next-episode h2') as HTMLElement;
          const track = document.querySelector('t-show-cast .carousel-track') as HTMLElement;
          return {
            detailsTop: Math.round(details.getBoundingClientRect().top),
            nextEpisodeTop: Math.round(nextEpisode.getBoundingClientRect().top),
            castTrackHeight: Math.round(track.getBoundingClientRect().height),
            scrollbarHeight: track.offsetHeight - track.clientHeight,
          };
        });

      const before = await readPositions();

      detailGate.release();
      await expect(page.getByText('Actor 1', { exact: true })).toBeVisible();
      const afterCast = await readPositions();
      if (process.platform !== 'darwin') {
        expect(afterCast.scrollbarHeight).toBeGreaterThan(0);
      }
      expect(afterCast.castTrackHeight).toBe(before.castTrackHeight);
      expect(afterCast.detailsTop).toBe(before.detailsTop);
      expect(afterCast.nextEpisodeTop).toBe(before.nextEpisodeTop);

      progressGate.release();
      episodeGate.release();
      tmdbEpisodeGate.release();
      await expect(page.getByRole('link', { name: /S01E01\s+Episode 1/ })).toBeVisible();
      const afterAll = await readPositions();
      expect(afterAll.detailsTop).toBe(before.detailsTop);
      expect(afterAll.nextEpisodeTop).toBe(before.nextEpisodeTop);
    } finally {
      await classicBrowser.close();
    }
  });

  test('shows the first episode when viewing a show page while logged out', async ({ page }) => {
    const progressRequests: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.endsWith('/progress/watched')) {
        progressRequests.push(request.url());
      }
    });

    await seedApp(page, {}, { auth: false });
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.slug}`), {
      ...breakingBad,
      overview: 'A chemistry teacher turned methamphetamine manufacturer.',
    });
    await mockTmdbShow(page, breakingBad);
    await mockFirstEpisode(page, breakingBad);

    await page.goto('/shows/s/breaking-bad');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Next episode/ })).toBeVisible();
    await expect(page.getByText(/S01E01\s+Pilot/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark as seen' })).toHaveCount(0);
    expect(progressRequests).toEqual([]);
  });

  test('paints cached TMDB summary immediately and loads extended detail on demand without flashing Trailer disabled', async ({
    page,
  }) => {
    await seedApp(page, watchedSeed);
    await mockTmdbPosterSizes(page);
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, {
        completed: 1,
        nextEpisode,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
    );

    const detailGate = createResponseGate();
    let detailRequested = false;
    await page.route(`${tmdbBaseUrl}/tv/${breakingBad.ids.tmdb}**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== `/3/tv/${breakingBad.ids.tmdb}`) {
        await route.fallback();
        return;
      }

      if (url.searchParams.get('append_to_response') === 'videos,external_ids,aggregate_credits') {
        detailRequested = true;
        await detailGate.wait;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ...makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
            aggregate_credits: {
              cast: [
                {
                  adult: false,
                  gender: 2,
                  id: 17419,
                  known_for_department: 'Acting',
                  name: 'Bryan Cranston',
                  original_name: 'Bryan Cranston',
                  popularity: 50,
                  profile_path: null,
                  roles: [{ credit_id: 'c1', character: 'Walter White', episode_count: 62 }],
                  total_episode_count: 62,
                  order: 0,
                },
              ],
            },
            external_ids: {
              facebook_id: null,
              freebase_id: null,
              freebase_mid: null,
              imdb_id: 'tt0903747',
              instagram_id: 'breakingbad',
              tvdb_id: 81189,
              tvrage_id: null,
              twitter_id: null,
            },
            videos: { results: [] },
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' })),
      });
    });

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    expect(detailRequested).toBe(false);

    await page.locator('t-show-list-item-wrapper a').first().click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');

    // Summary paints immediately while extended detail is still gated in flight.
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('Fixture TMDB overview.')).toBeVisible();
    await expect.poll(() => detailRequested).toBe(true);

    // ADR 0009: Trailer button stays enabled (not disabled) until TMDB confirms no trailer exists.
    const trailerButton = page.getByRole('button', { name: 'Trailer' });
    await expect(trailerButton).toBeEnabled();

    detailGate.release();

    await expect(page.getByText('Bryan Cranston')).toBeVisible();
    await expect(trailerButton).toBeDisabled();
    const instagramLink = page.getByRole('link', { name: 'Instagram' });
    await expect(instagramLink).toBeVisible();
    await expect(instagramLink).toHaveAttribute('href', 'https://www.instagram.com/breakingbad');
  });

  test('expands and collapses a long show description without changing the text layout', async ({
    page,
  }) => {
    const longOverview =
      'Walter White is an overqualified high school chemistry teacher struggling with a recent diagnosis of stage-three lung cancer. ' +
      'Turning to a life of crime, he partners with a former student named Jesse Pinkman to produce and distribute crystal meth ' +
      'to secure his family financial future before he dies, while navigating the dangers of the criminal underworld across Albuquerque ' +
      'and facing escalating consequences from rival cartels, federal investigators, and his own growing ambition as Heisenberg. ' +
      'Every decision pulls him deeper into a double life that threatens everyone he claims to protect and forces impossible choices ' +
      'between loyalty, survival, and pride as his empire expands across the American Southwest and beyond the border. ' +
      'As his brother-in-law Hank closes in on the truth behind the blue meth operation, Walter must outmaneuver ruthless distributors, ' +
      'corrupt lawyers, and his own deteriorating conscience while trying to keep Skyler and their children insulated from the fallout.';

    await seedApp(page, {
      ...watchedSeed,
      tmdbShows: {
        [String(breakingBad.ids.tmdb)]: {
          ...makeTmdbShow(breakingBad),
          overview: longOverview,
        },
      },
    });
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, {
        completed: 1,
        nextEpisode: nextEpisode,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
    );
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...makeTmdbShow(breakingBad),
      overview: longOverview,
    });

    await page.goto('/shows/s/breaking-bad');

    const moreButton = page.getByRole('button', { name: 'more' });
    await expect(moreButton).toBeVisible();
    await expect(moreButton).toHaveAttribute('aria-expanded', 'false');

    const measureOverview = (): Promise<{
      wrapperHeight: number;
      inlineHeight: string;
      inlineMaxBlockSize: string;
      words: { word: string; left: number; top: number }[];
    }> =>
      page.evaluate(() => {
        const wrapper = document.querySelector('t-show-header .overview-wrapper') as HTMLElement;
        const overview = document.querySelector('t-show-header .overview') as HTMLElement;
        const textNode = [...overview.childNodes].find(
          (node): node is Text =>
            node.nodeType === Node.TEXT_NODE && (node.textContent?.trim().length ?? 0) > 0,
        );
        if (!textNode) throw new Error('Expected overview text node');
        const content = textNode.textContent ?? '';
        const sampleWords = [
          'Walter',
          'chemistry',
          'diagnosis',
          'partners',
          'Pinkman',
          'Albuquerque',
          'Heisenberg',
        ];
        const overviewRect = overview.getBoundingClientRect();
        return {
          wrapperHeight: Math.round(wrapper.getBoundingClientRect().height),
          inlineHeight: wrapper.style.height,
          inlineMaxBlockSize: wrapper.style.maxBlockSize,
          words: sampleWords.map((word) => {
            const start = content.indexOf(word);
            const range = document.createRange();
            range.setStart(textNode, start);
            range.setEnd(textNode, start + word.length);
            const rect = range.getBoundingClientRect();
            return {
              word,
              left: Math.round(rect.left - overviewRect.left),
              top: Math.round(rect.top - overviewRect.top),
            };
          }),
        };
      });

    const readSettledHeight = async (): Promise<number | null> => {
      const state = await measureOverview();
      return state.inlineHeight === '' && state.inlineMaxBlockSize === ''
        ? state.wrapperHeight
        : null;
    };

    const beforeExpand = await measureOverview();

    await moreButton.click();
    const lessButton = page.getByRole('button', { name: 'less' });
    await expect(lessButton).toBeVisible();
    await expect(lessButton).toHaveAttribute('aria-expanded', 'true');

    await expect.poll(readSettledHeight).toBeGreaterThan(beforeExpand.wrapperHeight);

    const afterExpand = await measureOverview();
    expect(afterExpand.words).toEqual(beforeExpand.words);

    await lessButton.click();
    await expect(moreButton).toBeVisible();
    await expect(moreButton).toHaveAttribute('aria-expanded', 'false');

    await expect.poll(readSettledHeight).toBe(beforeExpand.wrapperHeight);

    const afterCollapse = await measureOverview();
    expect(afterCollapse.words).toEqual(beforeExpand.words);
  });

  test('keeps the show description on screen and shows a Snackbar when the show request fails after navigating from a list', async ({
    page,
  }) => {
    const overview = 'A high school chemistry teacher turns to manufacturing methamphetamine.';
    await seedApp(page, {
      ...watchedSeed,
      tmdbShows: {
        [String(breakingBad.ids.tmdb)]: {
          ...makeTmdbShow(breakingBad),
          overview,
        },
      },
    });
    await page.route(`https://api.trakt.tv/shows/${breakingBad.ids.slug}**`, (route) =>
      route.abort('internetdisconnected'),
    );
    await page.route(`https://api.themoviedb.org/3/tv/${breakingBad.ids.tmdb}**`, (route) =>
      route.abort('internetdisconnected'),
    );

    await page.clock.install();
    await page.goto('/shows/progress');
    await page.locator('t-show-list-item-wrapper a').first().click();

    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText(overview)).toBeVisible();

    const snackbar = page.locator('mat-snack-bar-container');
    await expect
      .poll(
        async () => {
          await page.clock.fastForward(5000);
          return (await snackbar.count()) > 0 ? snackbar.textContent() : '';
        },
        { timeout: 15000 },
      )
      .toContain('Could not reach the server. Check your connection and try again.');
    await expect(page.locator('t-error-text')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText(overview)).toBeVisible();
  });

  test('keeps the Progress list poster when the Show page opens', async ({ page }) => {
    const seasonTwo = makeEpisode(breakingBad, { season: 2, number: 1, title: 'The Next' });
    await seedApp(
      page,
      makeWatchedShowsSeed([{ show: breakingBad, completed: 1, next: seasonTwo }]),
    );
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.slug}`), breakingBad);
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/progress/watched`),
      makeShowProgress(breakingBad, {
        completed: 1,
        nextEpisode: seasonTwo,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, {
        posterPath: '/show.jpg',
        seasons: [makeTmdbShowSeason(2, '/season-2.jpg')],
      }),
    );
    const seasonTwoGate = createResponseGate();
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/2`),
      {
        ...makeTmdbSeason(breakingBad.ids.tmdb ?? 0, { seasonNumber: 2 }),
        poster_path: '/season-2.jpg',
      },
      { gate: seasonTwoGate.wait },
    );
    await mockTmdbPosterSizes(page);

    await page.goto('/shows/progress');

    const listPoster = page.locator('t-show-list-item img.artwork-image').first();
    await expect(listPoster).toHaveAttribute('src', /season-2\.jpg$/);

    await page.evaluate(() => {
      const sources: string[] = [];
      (window as Window & { posterSources?: string[] }).posterSources = sources;
      new MutationObserver(() => {
        const poster = document.querySelector('t-show-header img.artwork-image');
        if (!poster) return;
        const src = (poster as HTMLImageElement).src;
        if (sources[sources.length - 1] !== src) sources.push(src);
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['src'],
      });
    });

    const seasonTwoResponse = page.waitForResponse((res) =>
      res.url().includes(`/3/tv/${breakingBad.ids.tmdb}/season/2`),
    );
    await page.locator('t-show-list-item-wrapper a').first().click();

    const headerPoster = page.locator('t-show-header img.artwork-image');
    await expect(headerPoster).toHaveAttribute('src', /season-2\.jpg$/);
    seasonTwoGate.release();
    await seasonTwoResponse;
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );

    const posterSources = await page.evaluate(
      () => (window as Window & { posterSources?: string[] }).posterSources,
    );
    expect(posterSources).toEqual([expect.stringMatching(/season-2\.jpg$/)]);
  });

  test('keeps the list poster painted during the view transition while the header poster size loads', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await seedApp(page, {
      ...watchedSeed,
      tmdbShows: {
        [String(breakingBad.ids.tmdb)]: makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
      },
    });
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, {
        completed: 1,
        nextEpisode,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
    );
    const headerPosterGate = createResponseGate();
    await mockTmdbPosterSizes(page);
    await mockTmdbImageSize(page, 'w185', 185, 278, headerPosterGate.wait);

    await page.goto('/shows/progress');

    const expectImageLoaded = async (locator: Locator): Promise<void> => {
      await expect
        .poll(() =>
          locator.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
        )
        .toBe(true);
    };

    const listPoster = page.locator('t-show-list-item img.artwork-image').first();
    await expect(listPoster).toBeVisible();
    await expectImageLoaded(listPoster);
    const listLoadedSrc = await listPoster.evaluate((image: HTMLImageElement) => image.currentSrc);
    expect(listLoadedSrc).toContain('/w154/bb-poster.jpg');

    await page.evaluate(() => {
      const observedWindow = window as Window & { sawEmptyPlaceholder?: boolean };
      observedWindow.sawEmptyPlaceholder = false;
      new MutationObserver(() => {
        if (document.querySelector('t-show-header div.artwork-placeholder')) {
          observedWindow.sawEmptyPlaceholder = true;
        }
      }).observe(document.body, { subtree: true, childList: true });
    });

    await page.locator('t-show-list-item-wrapper a').first().click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');

    const standIn = page.locator('t-show-header img.artwork-stand-in');
    await expect(standIn).toBeVisible();
    await expect(standIn).toHaveAttribute('src', listLoadedSrc);
    await expect(standIn).toHaveAttribute('decoding', 'sync');
    await expectImageLoaded(standIn);
    await expect(page.locator('t-show-header a.poster-frame')).toHaveCSS(
      'view-transition-name',
      `show-${breakingBad.ids.slug}`,
    );

    headerPosterGate.release();

    const headerPoster = page.locator('t-show-header img.artwork-image');
    await expect(headerPoster).toHaveAttribute('src', /\/w185\/bb-poster\.jpg$/);
    await expectImageLoaded(headerPoster);
    await expect(standIn).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as Window & { sawEmptyPlaceholder?: boolean }).sawEmptyPlaceholder,
      ),
    ).toBe(false);
  });

  test('opens the poster in the lightbox when the artwork arrives after page load', async ({
    page,
  }) => {
    await seedApp(page);
    await mockShowPageApi(page, breakingBad);
    const tmdbGate = createResponseGate();
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { posterPath: '/poster.jpg' }),
      { gate: tmdbGate.wait },
    );
    await mockTmdbPosterSizes(page);

    await page.goto('/shows/s/breaking-bad');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    tmdbGate.release();

    const poster = page.locator('t-show-header a.image-link');
    await expect(poster).toBeVisible();
    await poster.click();

    await expect(page.locator('.pswp--open')).toBeVisible();
  });

  test('closes the poster lightbox with the browser back button instead of leaving the page', async ({
    page,
  }) => {
    await seedApp(page);
    await mockShowPageApi(page, breakingBad);
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { posterPath: '/poster.jpg' }),
    );
    await mockTmdbPosterSizes(page);

    await page.goto('/shows/s/breaking-bad');

    const poster = page.locator('t-show-header a.image-link');
    await expect(poster).toBeVisible();
    await poster.click();
    await expect(page.locator('.pswp--open')).toBeVisible();
    await expect(page).toHaveURL(/#artwork=poster$/);

    await page.goBack();

    await expect(page.locator('.pswp--open')).toHaveCount(0);
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('opens the poster again when the browser goes forward onto the named entry', async ({
    page,
  }) => {
    await seedApp(page);
    await mockShowPageApi(page, breakingBad);
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { posterPath: '/poster.jpg' }),
    );
    await mockTmdbPosterSizes(page);

    await page.goto('/shows/s/breaking-bad');

    const poster = page.locator('t-show-header a.image-link');
    await expect(poster).toBeVisible();
    await poster.click();
    await expect(page.locator('.pswp--open')).toBeVisible();

    await page.goBack();
    await expect(page.locator('.pswp--open')).toHaveCount(0);

    await page.goForward();

    await expect(page.locator('.pswp--open')).toBeVisible();
    await expect(page).toHaveURL(/#artwork=poster$/);
  });

  test('opens the poster named by a shared URL on load and waits for the view transition on reload', async ({
    page,
  }) => {
    await seedApp(page);
    await mockShowPageApi(page, breakingBad);
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { posterPath: '/poster.jpg' }),
    );
    await mockTmdbPosterSizes(page);
    await probeOverlayDuringViewTransition(page, '.pswp');

    await page.goto('/shows/s/breaking-bad#artwork=poster');

    await expect(page.locator('.pswp--open')).toBeVisible();
    await expect(page).toHaveURL(/#artwork=poster$/);

    await page.reload();

    await expect(page.locator('.pswp--open')).toBeVisible();
    const probe = await readOverlayTransitionProbe(page);
    expect(probe.viewTransitionCount).toBeGreaterThan(0);
    expect(probe.openedDuringTransition).toBe(false);
  });

  test('does not leave focus on the poster link when closing the lightbox with Escape', async ({
    page,
  }) => {
    await seedApp(page);
    await mockShowPageApi(page, breakingBad);
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { posterPath: '/poster.jpg' }),
    );
    await mockTmdbPosterSizes(page);

    await page.goto('/shows/s/breaking-bad');

    const poster = page.locator('t-show-header a.image-link');
    await expect(poster).toBeVisible();
    await poster.click();
    await expect(page.locator('.pswp--open')).toBeVisible();
    await expect(page.locator('.pswp__bg')).toHaveCSS('opacity', '0.8');

    await page.keyboard.press('Escape');

    await expect(page.locator('.pswp--open')).toHaveCount(0);
    await expect(poster).not.toBeFocused();
  });

  async function mockShowWithTrailer(page: Page): Promise<void> {
    await seedApp(page, watchedSeed);
    await mockShowPageApi(page, breakingBad);
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...makeTmdbShow(breakingBad),
      videos: {
        results: [
          {
            id: 'trailer-1',
            key: 'HhesaQXLuRY',
            name: 'Official Trailer',
            site: 'YouTube',
            type: 'Trailer',
            official: true,
          },
        ],
      },
    });
    await page.route('https://www.youtube.com/embed/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><html></html>',
      }),
    );
  }

  async function openTrailerDialog(page: Page): Promise<Locator> {
    await mockShowWithTrailer(page);

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await page.locator('t-show-list-item-wrapper a').first().click();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);

    const trailerButton = page.getByRole('button', { name: 'Trailer' });
    await expect(trailerButton).toBeEnabled();
    await trailerButton.click();

    const trailerFrame = page.getByTitle('Trailer');
    await expect(trailerFrame).toBeVisible();
    return trailerFrame;
  }

  test('darkens the trailer dialog mask, appends #trailer to the URL, and closes it with the browser back button instead of leaving the page', async ({
    page,
  }) => {
    const trailerFrame = await openTrailerDialog(page);
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad#trailer$/);

    const backdrop = page.locator('.cdk-overlay-backdrop.video-dialog-backdrop');
    await expect(backdrop).toBeVisible();
    await expect(backdrop).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.8)');

    const surface = page.locator('.video-dialog .mat-mdc-dialog-surface');
    await expect(surface).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(surface).toHaveCSS('overflow', 'hidden');

    await expect(trailerFrame).toHaveCSS('display', 'block');
    await expect(trailerFrame).toHaveCSS('background-color', 'rgb(0, 0, 0)');

    await page.goBack();

    await expect(trailerFrame).toBeHidden();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/shows\/progress$/);
  });

  test('reopens the trailer dialog when pressing browser forward after back', async ({ page }) => {
    const trailerFrame = await openTrailerDialog(page);
    await expect(page).toHaveURL(/#trailer$/);

    await page.goBack();
    await expect(trailerFrame).toBeHidden();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);

    await page.goForward();
    await expect(page.getByTitle('Trailer')).toBeVisible();
    await expect(page).toHaveURL(/#trailer$/);
    await expect(page.locator('.cdk-overlay-backdrop.video-dialog-backdrop')).toBeVisible();

    await page.goBack();
    await expect(page.getByTitle('Trailer')).toBeHidden();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);
  });

  test('opens the trailer dialog from a shared #trailer URL on load and strips the hash on Escape', async ({
    page,
  }) => {
    await mockShowWithTrailer(page);

    await page.goto('/shows/s/breaking-bad#trailer');

    const trailerFrame = page.getByTitle('Trailer');
    await expect(trailerFrame).toBeVisible();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad#trailer$/);

    await page.keyboard.press('Escape');

    await expect(trailerFrame).toBeHidden();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('waits for the initial view transition to finish before opening the trailer dialog on reload', async ({
    page,
  }) => {
    interface TransitionProbeWindow {
      trailerOpenedDuringTransition?: boolean;
      viewTransitionCount?: number;
    }

    await mockShowWithTrailer(page);
    await page.addInitScript(() => {
      const probeWindow = window as unknown as TransitionProbeWindow;
      const originalStartViewTransition = document.startViewTransition?.bind(document);
      if (!originalStartViewTransition) return;
      let transitionActive = false;
      probeWindow.trailerOpenedDuringTransition = false;
      probeWindow.viewTransitionCount = 0;
      const observer = new MutationObserver(() => {
        if (transitionActive && document.querySelector('.video-dialog, .video-dialog-backdrop')) {
          probeWindow.trailerOpenedDuringTransition = true;
        }
      });
      observer.observe(document, { childList: true, subtree: true });
      document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
        transitionActive = true;
        probeWindow.viewTransitionCount = (probeWindow.viewTransitionCount ?? 0) + 1;
        const transition = originalStartViewTransition(update);
        void transition.finished
          .catch(() => undefined)
          .finally(() => {
            transitionActive = false;
          });
        return transition;
      }) as typeof document.startViewTransition;
    });

    await page.goto('/shows/s/breaking-bad#trailer');
    await expect(page.getByTitle('Trailer')).toBeVisible();

    await page.reload();

    await expect(page.getByTitle('Trailer')).toBeVisible();
    await expect(page.locator('.cdk-overlay-backdrop.video-dialog-backdrop')).toBeVisible();
    const probe = await page.evaluate(() => {
      const probeWindow = window as unknown as TransitionProbeWindow;
      return {
        openedDuringTransition: probeWindow.trailerOpenedDuringTransition,
        viewTransitionCount: probeWindow.viewTransitionCount,
      };
    });
    expect(probe.viewTransitionCount).toBeGreaterThan(0);
    expect(probe.openedDuringTransition).toBe(false);
  });

  test('removes the trailer dialog history entry when closed with Escape so back leaves the page', async ({
    page,
  }) => {
    const trailerFrame = await openTrailerDialog(page);
    await expect(page).toHaveURL(/#trailer$/);

    await page.keyboard.press('Escape');
    await expect(trailerFrame).toBeHidden();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/shows\/progress$/);
  });

  test('adds the show to the watchlist from the header', async ({ page }) => {
    await seedApp(page);
    await mockShowPageApi(page, breakingBad);
    mockWatchlistAdd(page, breakingBad);

    await page.goto('/shows/s/breaking-bad');

    await page.getByRole('button', { name: 'Add to watchlist' }).click();
    await expect(page.getByRole('button', { name: 'Remove from watchlist' })).toBeVisible();
  });

  test('removes the show from the watchlist from the header', async ({ page }) => {
    await seedApp(page, { watchlist: [makeWatchlistItem(breakingBad)] });
    await mockShowPageApi(page, breakingBad);
    mockWatchlistRemove(page, breakingBad);

    await page.goto('/shows/s/breaking-bad');

    await page.getByRole('button', { name: 'Remove from watchlist' }).click();
    await expect(page.getByRole('button', { name: 'Add to watchlist' })).toBeVisible();
  });

  test('marks the next episode as seen and advances to the next episode', async ({ page }) => {
    const addGate = createResponseGate();
    await seedApp(page, seenFlowSeed);
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, {
        completed: 1,
        nextEpisode: nextEpisode,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
    );
    mockEpisodeHistoryActions(page);
    await page.route('https://api.trakt.tv/sync/history', async (route) => {
      await addGate.wait;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ added: { episodes: [] }, not_found: { episodes: [] } }),
      });
    });

    await page.goto('/shows/s/breaking-bad');

    const markSeen = page.getByRole('button', { name: 'Mark as seen' });
    await expect(markSeen).toBeEnabled();
    const addRequestPromise = page.waitForRequest(
      (request) =>
        request.method() === 'POST' && new URL(request.url()).pathname === '/sync/history',
    );
    await markSeen.click();
    await expect(markSeen).toBeDisabled();
    await expect(page.locator('t-episode mat-spinner')).toHaveCount(0);

    const addRequest = await addRequestPromise;
    expect(addRequest.postDataJSON()).toMatchObject({ episodes: [{ ids: nextEpisode.ids }] });
    addGate.release();
    await expect(page.getByText('A New Beginning')).toBeVisible();
  });

  test('shows "No next episode" as soon as the last episode is marked as seen', async ({
    page,
  }) => {
    const addGate = createResponseGate();
    const lastEpisodeSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 2, next: lastAiredEpisode },
    ]);
    await seedApp(page, {
      ...lastEpisodeSeed,
      showsEpisodes: {
        ...lastEpisodeSeed.showsEpisodes,
        [`${breakingBad.ids.trakt}-1-2`]: makeEpisodeFull(breakingBad, {
          season: 1,
          number: 2,
          title: lastAiredEpisode.title,
          firstAired: '2024-01-02T20:00:00.000Z',
        }),
      },
      tmdbEpisodes: {
        [`${breakingBad.ids.tmdb}-1-2`]: makeTmdbEpisode(breakingBad, 1, 2, lastAiredEpisode.title),
      },
    });
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, {
        completed: 1,
        aired: 2,
        nextEpisode: lastAiredEpisode,
        lastEpisodeSeason: 1,
        lastEpisodeNumber: 1,
      }),
    );
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2`),
      makeEpisodeFull(breakingBad, { season: 1, number: 2, title: lastAiredEpisode.title }),
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/2`),
      makeTmdbEpisode(breakingBad, 1, 2, lastAiredEpisode.title),
    );
    await page.route('https://api.trakt.tv/sync/history', async (route) => {
      await addGate.wait;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ added: { episodes: [] }, not_found: { episodes: [] } }),
      });
    });

    await page.goto('/shows/s/breaking-bad');

    const markSeen = page.getByRole('button', { name: 'Mark as seen' });
    await expect(markSeen).toBeEnabled();
    await markSeen.click();

    await expect(page.locator('t-show-next-episode t-episode')).toBeVisible();
    await expect(markSeen).toBeDisabled();
    await expect(page.locator('t-show-next-episode .seen-particles .particle')).toHaveCount(8);
    await expect(page.locator('t-show-next-episode .no-next-episode')).toHaveCount(0);

    await expect(page.locator('t-show-next-episode t-episode')).toHaveCount(0);
    await expect(page.locator('t-show-next-episode .seen-particles')).toHaveCount(0);
    await expect(page.locator('t-show-next-episode .no-next-episode')).toBeVisible();

    addGate.release();
    await expect(page.locator('t-show-next-episode .no-next-episode')).toBeVisible();
  });

  test('morphs the next episode still into the Episode page', async ({ page }) => {
    const messages: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        messages.push(message.text());
      }
    });

    await recordTransitionNames(page);
    await mockEpisodeStill(page);

    await page.goto('/shows/s/breaking-bad');

    const still = page.locator('t-episode-still a.still-wrapper');
    await expect(still).toBeVisible();
    await still.click();

    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/2');
    await expect(page.locator('t-episode-still .still-wrapper')).toHaveCSS(
      'view-transition-name',
      STILL_TRANSITION_NAME,
    );

    expect((await recordedNames(page)).old).toEqual([[STILL_TRANSITION_NAME]]);
    expect(messages.filter((text) => /duplicate view-transition-name/i.test(text))).toEqual([]);
  });

  test('links the fallback still of the next episode to the Episode page', async ({ page }) => {
    await mockEpisodeStill(page, null);

    await page.goto('/shows/s/breaking-bad');

    const still = page.locator('t-episode-still a.still-wrapper');
    await expect(still.locator('img[alt="Open episode"]')).toBeVisible();
    await still.click();

    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/2');
  });

  test('morphs the still back into the next episode block', async ({ page }) => {
    const messages: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        messages.push(message.text());
      }
    });

    await recordTransitionNames(page);
    await mockEpisodeStill(page);

    await page.goto('/shows/s/breaking-bad');
    await page.locator('t-episode-still a.still-wrapper').click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/2');

    await page.goBack();

    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.locator('t-episode-still a.still-wrapper')).toHaveCSS(
      'view-transition-name',
      STILL_TRANSITION_NAME,
    );

    expect((await recordedNames(page)).new.at(-1)).toContain(STILL_TRANSITION_NAME);
    expect(messages.filter((text) => /duplicate view-transition-name/i.test(text))).toEqual([]);
  });

  test('holds the outgoing still while there is a copy to morph it into', async ({ page }) => {
    await mockEpisodeStill(page);

    await page.goto('/shows/s/breaking-bad');
    await page.locator('t-episode-still a.still-wrapper').click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/2');
    await expect(page.locator('t-episode-still .still-wrapper')).toHaveCSS(
      'view-transition-name',
      STILL_TRANSITION_NAME,
    );

    await stretchStillTransition(page);

    await page.goBack();
    await expect(page).toHaveURL('/shows/s/breaking-bad');

    const { outgoingAnimation, incomingBlend } = await page.evaluate(async () => {
      const oldStyle = (): CSSStyleDeclaration =>
        getComputedStyle(document.documentElement, '::view-transition-old(episode-still)');
      const newStyle = (): CSSStyleDeclaration =>
        getComputedStyle(document.documentElement, '::view-transition-new(episode-still)');
      const deadline = performance.now() + 2000;
      while (
        performance.now() < deadline &&
        (newStyle().mixBlendMode !== 'normal' || oldStyle().animationName !== 'none')
      ) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return {
        outgoingAnimation: oldStyle().animationName,
        incomingBlend: newStyle().mixBlendMode,
      };
    });
    expect(incomingBlend).toBe('normal');
    expect(outgoingAnimation).toBe('none');
  });

  test('fades the still out with the page when it has no still to morph into', async ({ page }) => {
    await recordTransitionNames(page);
    await mockEpisodeStill(page);

    await page.goto('/shows/s/breaking-bad');
    await page.locator('t-episode-still a.still-wrapper').click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/2');
    await expect(page.locator('t-episode-still .still-wrapper')).toHaveCSS(
      'view-transition-name',
      STILL_TRANSITION_NAME,
    );
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((animation) => animation.finished)),
    );

    await stretchStillTransition(page);

    await page.getByRole('link', { name: 'Trakify' }).first().click();
    await expect(page).toHaveURL('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    const names = await recordedNames(page);
    expect(names.old.at(-1)).toContain(STILL_TRANSITION_NAME);
    expect(names.new.at(-1)).not.toContain(STILL_TRANSITION_NAME);

    const animationName = await page.evaluate(async () => {
      const read = (): string =>
        getComputedStyle(document.documentElement, '::view-transition-old(episode-still)')
          .animationName;
      const deadline = performance.now() + 2000;
      while (performance.now() < deadline) {
        const name = read();
        if (name && name !== 'none') return name;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return read();
    });
    expect(animationName).not.toBe('none');
  });

  test('takes the still name off again once the morph back has run', async ({ page }) => {
    await mockEpisodeStill(page);

    await page.goto('/shows/s/breaking-bad');
    await page.locator('t-episode-still a.still-wrapper').click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/2');

    await page.goBack();

    const still = page.locator('t-episode-still a.still-wrapper');
    await expect(still).toHaveCSS('view-transition-name', STILL_TRANSITION_NAME);
    await expect(still).not.toHaveCSS('view-transition-name', STILL_TRANSITION_NAME);
  });

  test('loads additional Cast cards when scrolling the horizontal carousel to the end', async ({
    page,
  }) => {
    const castCount = 45;
    await seedApp(page, {}, { auth: false });
    await mockTmdbPosterSizes(page);
    await mockShowPageApi(page, breakingBad);
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
      aggregate_credits: {
        cast: Array.from({ length: castCount }, (_, index) => {
          const number = index + 1;
          return {
            adult: false,
            gender: 2,
            id: 5000 + number,
            known_for_department: 'Acting',
            name: `Cast Member ${number}`,
            original_name: `Cast Member ${number}`,
            popularity: 100 - number,
            profile_path: `/cast-${number}.jpg`,
            roles: [
              {
                credit_id: `credit-${number}`,
                character: `Character ${number}`,
                episode_count: 10,
              },
            ],
            total_episode_count: 10,
            order: index,
          };
        }),
      },
    });
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/people`), {
      cast: [],
      crew: {},
    });

    await page.goto('/shows/s/breaking-bad');

    const castRegion = page.getByRole('region', { name: 'Cast' });
    const track = castRegion.locator('.carousel-track');
    await expect(castRegion.getByRole('link')).toHaveCount(20);
    await expect(castRegion.getByText('Cast Member 1', { exact: true })).toBeVisible();
    await expect(castRegion.getByText('Cast Member 21', { exact: true })).toHaveCount(0);

    await track.evaluate((element) => {
      element.scrollTo({ left: element.scrollWidth, behavior: 'instant' });
    });
    await expect(castRegion.getByRole('link')).toHaveCount(40);
    await expect(castRegion.getByText('Cast Member 40', { exact: true })).toBeAttached();

    await track.evaluate((element) => {
      element.scrollTo({ left: element.scrollWidth, behavior: 'instant' });
    });
    await expect(castRegion.getByRole('link')).toHaveCount(castCount);
    await expect(castRegion.getByText(`Cast Member ${castCount}`, { exact: true })).toBeAttached();
    await expect(castRegion.locator('.load-more-sentinel')).toHaveCount(0);
  });
});
