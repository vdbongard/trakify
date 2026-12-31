import { expect, test, type Locator, type Page } from '@playwright/test';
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
import {
  probeShowPosterTransition,
  readAnimatedTransitionGroups,
  readShowPosterTransitionProbe,
  recordAnimatedTransitionGroups,
  recordTransitionNames,
  recordedNames,
  resetShowPosterTransitionProbe,
  waitForViewTransition,
  type VisualRect,
} from './helpers/transitions';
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

interface FavoriteTransitionsLog {
  started: string[];
  ended: string[];
}

function readFavoriteTransitions(page: Page): Promise<FavoriteTransitionsLog> {
  return page.evaluate(
    () =>
      (window as unknown as { favoriteTransitions: FavoriteTransitionsLog }).favoriteTransitions,
  );
}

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

  test('requests a w185 poster on 1x desktop via responsive srcset and preserves poster view transitions', async ({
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
      expectedSize: 'w185',
      expectedWidth: 160,
    });

    expect(posterRequests).toContain(`${tmdbImageBaseUrl}/t/p/w185/desktop-poster.jpg`);
    expect(posterRequests).not.toContain(`${tmdbImageBaseUrl}/t/p/w342/desktop-poster.jpg`);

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
      ...makeWatchedShowsSeed(shows.map((show) => ({ show }))),
      config,
    });

    await page.goto('/shows/progress');
    const listItems = page.getByRole('listitem');
    await expect(listItems).toHaveCount(20);

    const targetRow = listItems.filter({
      has: page.getByRole('heading', { name: 'Favorite Scroll Show 16', exact: true }),
    });
    await targetRow.scrollIntoViewIfNeeded();
    await targetRow.evaluate(
      (element) =>
        new Promise<void>((resolve) => {
          const beforeScrollY = window.scrollY;
          let settled = false;
          const finish = (): void => {
            if (settled) return;
            settled = true;
            setTimeout(resolve, 200);
          };
          window.addEventListener('scroll', finish, { once: true });
          element.scrollIntoView({ block: 'center' });
          if (window.scrollY === beforeScrollY) {
            window.removeEventListener('scroll', finish);
            finish();
          }
        }),
    );

    const scrollBeforeFavorite = await page.evaluate(() => window.scrollY);
    expect(scrollBeforeFavorite).toBeGreaterThan(0);

    await listItems.evaluateAll((rows) => {
      const state: FavoriteTransitionsLog = {
        started: [],
        ended: [],
      };
      (window as unknown as Record<string, unknown>)['favoriteTransitions'] = state;
      rows.forEach((row) => {
        const title = row.querySelector('h2, [role="heading"]')?.textContent?.trim() ?? '';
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

    await expect(listItems.first()).toContainText('Favorite Scroll Show 16');

    await expect
      .poll(async () => (await readFavoriteTransitions(page)).started)
      .toEqual(expect.arrayContaining(['Favorite Scroll Show 16', 'Favorite Scroll Show 17']));

    await expect
      .poll(async () => (await readFavoriteTransitions(page)).ended)
      .toEqual(expect.arrayContaining(['Favorite Scroll Show 16', 'Favorite Scroll Show 17']));

    await expect(listItems.and(page.locator('.move'))).toHaveCount(0);
  });

  test('morphs the show poster when navigating back to a scrolled second page of progress shows', async ({
    page,
  }) => {
    const shows: Show[] = Array.from({ length: 25 }, (_, index) =>
      makeShow({
        trakt: 1000 + index + 1,
        slug: `progress-return-show-${index + 1}`,
        title: `Progress Return Show ${index + 1}`,
        year: 2024,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      }),
    );
    const targetShow = shows[20];

    await mockTmdbPosterSizes(page);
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
      const show = shows.find((item) => item.ids.tmdb === tmdbId) ?? breakingBad;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeTmdbShow(show, { posterPath: `/progress-${show.ids.tmdb}.jpg` })),
      });
    });
    await mockShowPageApi(page, targetShow);
    await recordAnimatedTransitionGroups(page);

    await page.goto('/shows/progress');
    await expect(
      page.getByRole('heading', { name: 'Progress Return Show 20', exact: true }),
    ).toBeVisible();

    const sentinel = page.locator('t-infinite-scroll .page-sentinel');
    await sentinel.scrollIntoViewIfNeeded();

    const targetHeading = page.getByRole('heading', {
      name: 'Progress Return Show 21',
      exact: true,
    });
    await expect(targetHeading).toBeVisible();
    await targetHeading.scrollIntoViewIfNeeded();

    await targetHeading.click();
    await expect(page).toHaveURL(`/shows/s/${targetShow.ids.slug}`);
    await expect(page.getByRole('heading', { name: 'Progress Return Show 21' })).toBeVisible();
    await waitForViewTransition(page);

    const transitionsBeforeBack = (await readAnimatedTransitionGroups(page)).length;
    await page.goBack();
    await expect(page).toHaveURL('/shows/progress');
    await expect(targetHeading).toBeVisible();
    await waitForViewTransition(page);

    const transitions = await readAnimatedTransitionGroups(page);
    expect(transitions.length).toBeGreaterThan(transitionsBeforeBack);
    expect(transitions[transitions.length - 1]).toContain(`show-${targetShow.ids.slug}`);
  });

  test('names only the clicked show poster, compositor-accelerates its group morph, and defers IndexedDB writes during the view transition', async ({
    page,
  }) => {
    const shows: Show[] = Array.from({ length: 8 }, (_, index) =>
      makeShow({
        trakt: 5000 + index + 1,
        slug: `perf-show-${index + 1}`,
        title: `Perf Show ${index + 1}`,
        year: 2025,
        tmdb: 6000 + index + 1,
        tvdb: 7000 + index + 1,
      }),
    );
    const targetShow = shows[0];
    const tmdbShowsById = Object.fromEntries(
      shows.map((show) => [
        String(show.ids.tmdb),
        makeTmdbShow(show, { posterPath: `/perf-${show.ids.tmdb}.jpg` }),
      ]),
    );

    await mockTmdbPosterSizes(page);
    await seedApp(page, {
      ...makeWatchedShowsSeed(
        shows.map((show, index) => ({
          show,
          lastWatchedAt: new Date(Date.UTC(2026, 4, 25 - index, 12, 0, 0)).toISOString(),
        })),
      ),
      tmdbShows: tmdbShowsById,
    });
    await mockShowPageApi(page, targetShow);
    await mockTmdbShow(page, targetShow, tmdbShowsById[String(targetShow.ids.tmdb)]);

    await recordTransitionNames(page);
    await probeShowPosterTransition(page, `::view-transition-group(show-${targetShow.ids.slug})`);

    const measureElementRect = (locator: Locator): Promise<VisualRect> =>
      locator.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      });
    const expectRectCloseTo = (actual: VisualRect, expected: VisualRect): void => {
      expect(actual.left).toBeCloseTo(expected.left, 0);
      expect(actual.top).toBeCloseTo(expected.top, 0);
      expect(actual.width).toBeCloseTo(expected.width, 0);
      expect(actual.height).toBeCloseTo(expected.height, 0);
    };

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Perf Show 1', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Perf Show 2', exact: true })).toBeVisible();
    await waitForViewTransition(page);

    const listPosterRect = await measureElementRect(
      page.getByRole('img', { name: 'Perf Show 1 Poster' }),
    );
    await resetShowPosterTransitionProbe(page);

    const cdp = await page.context().newCDPSession(page);
    const traceEvents: { name?: string; args?: { data?: Record<string, unknown> } }[] = [];
    cdp.on('Tracing.dataCollected', (event) => {
      traceEvents.push(...(event.value as typeof traceEvents));
    });
    const traceComplete = new Promise<void>((resolve) =>
      cdp.once('Tracing.tracingComplete', () => resolve()),
    );
    await cdp.send('Tracing.start', { categories: 'blink.animations' });

    await page.getByRole('link', { name: /Perf Show 1\b/ }).click();
    await expect(page).toHaveURL(`/shows/s/${targetShow.ids.slug}`);
    await expect(page.getByRole('heading', { name: 'Perf Show 1' })).toBeVisible();
    await waitForViewTransition(page);

    await cdp.send('Tracing.end');
    await traceComplete;
    await cdp.detach();

    const detailPosterRect = await measureElementRect(
      page.locator('t-detail-header .poster-frame'),
    );
    const transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toEqual([`show-${targetShow.ids.slug}`]);
    expect(transitions.new.at(-1)).toEqual([`show-${targetShow.ids.slug}`]);

    const outboundProbe = await readShowPosterTransitionProbe(page);
    expect(outboundProbe.indexedDbPutsDuringTransition).toBe(0);
    expect(outboundProbe.groupAnimationProperties).toEqual([['transform']]);
    expect(outboundProbe.groupSnapshots).toHaveLength(1);
    expect(outboundProbe.groupSnapshots[0].zIndex).toBe('50');
    expect(outboundProbe.groupSnapshots[0].easing).toBe('ease');
    expectRectCloseTo(outboundProbe.groupSnapshots[0].from, listPosterRect);
    expectRectCloseTo(outboundProbe.groupSnapshots[0].to, detailPosterRect);

    const widthHeightFailures = traceEvents.filter(
      (event) =>
        event.name === 'Animation' &&
        Array.isArray(event.args?.data?.['unsupportedProperties']) &&
        (event.args?.data?.['unsupportedProperties'] as string[]).includes('width'),
    );
    expect(widthHeightFailures).toEqual([]);

    // Verify return navigation (Show -> Progress) also promotes transform-only and preserves bounds
    await page.goBack();
    await expect(page).toHaveURL('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Perf Show 1', exact: true })).toBeVisible();
    await waitForViewTransition(page);

    const returnProbe = await readShowPosterTransitionProbe(page);
    expect(returnProbe.groupAnimationProperties).toEqual([['transform'], ['transform']]);
    expect(returnProbe.groupSnapshots).toHaveLength(2);
    expect(returnProbe.groupSnapshots[1].zIndex).toBe('50');
    expect(returnProbe.groupSnapshots[1].easing).toBe('ease');
    expectRectCloseTo(returnProbe.groupSnapshots[1].from, detailPosterRect);
    expectRectCloseTo(returnProbe.groupSnapshots[1].to, listPosterRect);
  });
});
