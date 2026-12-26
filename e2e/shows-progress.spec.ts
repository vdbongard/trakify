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
  tmdbBaseUrl,
  tmdbImageBaseUrl,
  trackPosterRequestsAndImageWarnings,
} from './helpers/api';
import { seedApp } from './helpers/seed';
import { recordTransitionNames, recordedNames } from './helpers/transitions';
import {
  breakingBad,
  defaultConfig,
  gameOfThrones,
  makeEpisode,
  makeEpisodeFull,
  makeLastActivity,
  makeShow,
  makeShowProgress,
  makeTmdbEpisode,
  makeTmdbSeason,
  makeTmdbShow,
  makeTmdbShowSeason,
  makeWatchedShowsSeed,
  type Show,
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
    const episode2 = makeEpisodeFull(breakingBad, { season: 1, number: 2, title: 'The Next' });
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
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2`),
      episode2,
    );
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

  test('loads progress shows in pages of 20 and appends the next page on scroll', async ({
    page,
  }) => {
    const shows: Show[] = Array.from({ length: 25 }, (_, index) =>
      makeShow({
        trakt: 1000 + index + 1,
        slug: `progress-show-${index + 1}`,
        title: `Progress Show ${index + 1}`,
        year: 2024,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      }),
    );
    const requestedTmdbIds: number[] = [];

    await seedApp(
      page,
      makeWatchedShowsSeed(
        shows.map((show, index) => ({
          show,
          lastWatchedAt: new Date(Date.UTC(2026, 4, 25 - index, 12, 0, 0)).toISOString(),
        })),
      ),
    );
    await page.route(`${tmdbBaseUrl}/tv/**`, async (route) => {
      const url = new URL(route.request().url());
      const tmdbId = Number(url.pathname.split('/').pop());
      requestedTmdbIds.push(tmdbId);
      const show = shows.find((item) => item.ids.tmdb === tmdbId);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeTmdbShow(show ?? breakingBad)),
      });
    });

    await page.goto('/shows/progress');

    await expect(page.getByRole('heading', { name: 'Progress Show 1', exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Progress Show 20', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Progress Show 21', exact: true })).toHaveCount(
      0,
    );
    await expect.poll(() => requestedTmdbIds.length).toBe(20);
    expect(requestedTmdbIds.every((id) => id <= 2020)).toBe(true);

    const sentinel = page.locator('t-infinite-scroll .page-sentinel');
    await expect(sentinel).toHaveCount(1);
    await sentinel.scrollIntoViewIfNeeded();

    await expect(
      page.getByRole('heading', { name: 'Progress Show 21', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Progress Show 25', exact: true }),
    ).toBeVisible();
    await expect(sentinel).toHaveCount(0);
    await expect.poll(() => requestedTmdbIds.length).toBe(25);
  });

  test('animates list entries when favoriting a Show whose target position is above the viewport', async ({
    page,
  }) => {
    const shows: Show[] = Array.from({ length: 20 }, (_, index) =>
      makeShow({
        trakt: 1000 + index + 1,
        slug: `favorite-scroll-show-${index + 1}`,
        title: `Favorite Scroll Show ${index + 1}`,
        year: 2024,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      }),
    );
    const config = defaultConfig();
    config.sort.by = 'Last watched';
    config.sortOptions = [{ name: 'Favorites first', value: true }];

    await seedApp(page, {
      ...makeWatchedShowsSeed(
        shows.map((show, index) => ({
          show,
          lastWatchedAt: new Date(Date.UTC(2026, 4, 25 - index, 12, 0, 0)).toISOString(),
        })),
      ),
      tmdbShows: Object.fromEntries(
        shows.map((show) => [String(show.ids.tmdb), makeTmdbShow(show)]),
      ),
      config,
    });

    await page.goto('/shows/progress');
    await expect(page.getByRole('listitem')).toHaveCount(20);

    const targetRow = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: 'Favorite Scroll Show 16', exact: true }) });
    await targetRow.scrollIntoViewIfNeeded();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const rows = document.querySelectorAll('t-show-list-item-wrapper');
          const beforeScrollY = window.scrollY;
          let settled = false;
          const finish = (): void => {
            if (settled) return;
            settled = true;
            setTimeout(resolve, 200);
          };
          window.addEventListener('scroll', finish, { once: true });
          rows[15]?.scrollIntoView({ block: 'center' });
          if (window.scrollY === beforeScrollY) {
            window.removeEventListener('scroll', finish);
            finish();
          }
        }),
    );

    const scrollBeforeFavorite = await page.evaluate(() => window.scrollY);
    expect(scrollBeforeFavorite).toBeGreaterThan(0);

    await page.evaluate(() => {
      const state = {
        started: [] as string[],
        ended: [] as string[],
      };
      (window as unknown as Record<string, unknown>)['favoriteTransitions'] = state;
      document.querySelectorAll('t-show-list-item-wrapper').forEach((row) => {
        const title = row.querySelector('h2')?.textContent?.trim() ?? '';
        row.addEventListener('transitionstart', (event) => {
          if (event.target === row && event.propertyName === 'transform') {
            state.started.push(title);
          }
        });
        row.addEventListener('transitionend', (event) => {
          if (event.target === row && event.propertyName === 'transform') {
            state.ended.push(title);
          }
        });
      });
    });

    await targetRow.getByRole('heading', { name: 'Favorite Scroll Show 16', exact: true }).hover();
    await targetRow.getByRole('button', { name: 'Favorite' }).click();

    await expect(page.getByRole('listitem').first()).toContainText('Favorite Scroll Show 16');

    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                favoriteTransitions: { started: string[]; ended: string[] };
              }
            ).favoriteTransitions.started,
        ),
      )
      .toEqual(expect.arrayContaining(['Favorite Scroll Show 16', 'Favorite Scroll Show 17']));

    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                favoriteTransitions: { started: string[]; ended: string[] };
              }
            ).favoriteTransitions.ended,
        ),
      )
      .toEqual(expect.arrayContaining(['Favorite Scroll Show 16', 'Favorite Scroll Show 17']));

    await expect(page.locator('t-show-list-item-wrapper.move')).toHaveCount(0);
  });
});
