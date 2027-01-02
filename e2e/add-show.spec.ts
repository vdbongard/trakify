import { expect, test, type Page } from '@playwright/test';
import { queryKeys } from '../src/app/core/query/query-keys';
import {
  expectNoAriaHiddenFocusableElements,
  expectNoSearchFieldFocusTrapAnchors,
} from './helpers/a11y';
import {
  blockExternalTraffic,
  createResponseGate,
  expectLoadedResponsivePoster,
  mockFirstEpisode,
  mockTmdb,
  mockTmdbPosterSizes,
  mockTmdbShow,
  mockTrakt,
  mockWatchlistAdd,
  mockWatchlistRemove,
  pathEquals,
  tmdbBaseUrl,
  tmdbImageBaseUrl,
  trackPosterRequestsAndImageWarnings,
} from './helpers/api';
import { readPersistedQueryCache, seedApp } from './helpers/seed';
import {
  readAnimatedTransitionGroups,
  recordAnimatedTransitionGroups,
  waitForViewTransition,
} from './helpers/transitions';
import {
  breakingBad,
  defaultConfig,
  makeShow,
  makeTmdbShow,
  makeWatchlistItem,
  theWire,
  type Show,
} from './helpers/fixtures';

function searchResult(show: Show): { score: number; type: 'show'; show: Show } {
  return { score: 0.5, type: 'show', show };
}

function makeWeeklyEntry(
  show: Show,
  index = 0,
): {
  watcher_count: number;
  play_count: number;
  collected_count: number;
  collector_count: number;
  show: Show;
} {
  return {
    watcher_count: 1000 - index,
    play_count: 1200 - index,
    collected_count: 0,
    collector_count: 0,
    show,
  };
}

async function mockWeeklyShows(page: Page, shows: Show[]): Promise<{ getRequests: () => number }> {
  let requests = 0;
  await page.route(
    (url) => url.pathname === '/shows/watched/weekly',
    async (route) => {
      requests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(shows.map((show, index) => makeWeeklyEntry(show, index))),
      });
    },
  );
  return { getRequests: () => requests };
}

async function mockShows(page: Page, shows: Show[]): Promise<void> {
  await Promise.all(
    shows.map((show) => mockTmdb(page, pathEquals(`/3/tv/${show.ids.tmdb}`), makeTmdbShow(show))),
  );
}

function mockSearch(page: Page, shows: Show[]): void {
  void mockTrakt(page, pathEquals('/search/show'), shows.map(searchResult));
}

async function expectAccessibleDiscoverySearch(page: Page, path: string): Promise<void> {
  await mockTrakt(page, pathEquals('/shows/watched/weekly'), [
    {
      watcher_count: 1000,
      play_count: 1200,
      collected_count: 0,
      collector_count: 0,
      show: breakingBad,
    },
  ]);
  await mockShows(page, [breakingBad]);

  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

  const searchInput = page.getByRole('searchbox', { name: 'Search shows...' });
  await expect(searchInput).not.toBeFocused();
  await expectNoAriaHiddenFocusableElements(page);
  await expectNoSearchFieldFocusTrapAnchors(page, searchInput);

  await searchInput.focus();
  await expect(searchInput).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(searchInput).not.toBeFocused();
}

test.describe('Add show', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await seedApp(page);
  });

  test('shows the most watched shows', async ({ page }) => {
    void mockTrakt(page, pathEquals('/shows/watched/weekly'), [
      {
        watcher_count: 1000,
        play_count: 1200,
        collected_count: 0,
        collector_count: 0,
        show: breakingBad,
      },
      {
        watcher_count: 900,
        play_count: 1000,
        collected_count: 0,
        collector_count: 0,
        show: theWire,
      },
    ]);
    mockShows(page, [breakingBad, theWire]);

    await page.goto('/shows/add-show');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The Wire' })).toBeVisible();
  });

  test('loads weekly shows in pages of 20 and paginates across chip switches', async ({ page }) => {
    const weeklyPage1: Show[] = Array.from({ length: 20 }, (_, index) =>
      makeShow({
        trakt: 1000 + index + 1,
        slug: `weekly-show-${index + 1}`,
        title: `Weekly Show ${index + 1}`,
        year: 2024,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      }),
    );
    const weeklyPage2: Show[] = [
      makeShow({
        trakt: 1021,
        slug: 'weekly-show-21',
        title: 'Weekly Show 21',
        year: 2025,
        tmdb: 2021,
        tvdb: 3021,
      }),
    ];
    const trendingPage1: Show[] = Array.from({ length: 20 }, (_, index) =>
      makeShow({
        trakt: 4000 + index + 1,
        slug: `trending-show-${index + 1}`,
        title: `Trending Show ${index + 1}`,
        year: 2024,
        tmdb: 5000 + index + 1,
        tvdb: 6000 + index + 1,
      }),
    );
    const trendingPage2: Show[] = [
      makeShow({
        trakt: 4021,
        slug: 'trending-show-21',
        title: 'Trending Show 21',
        year: 2025,
        tmdb: 5021,
        tvdb: 6021,
      }),
    ];
    const weeklyRequests: string[] = [];
    const trendingRequests: string[] = [];
    const weeklyPage2Gate = createResponseGate();

    await page.route(
      (url) => url.pathname === '/shows/watched/weekly',
      async (route) => {
        const url = new URL(route.request().url());
        const pageParam = url.searchParams.get('page');
        weeklyRequests.push(`${pageParam}:${url.searchParams.get('limit')}`);
        if (pageParam === '2') await weeklyPage2Gate.wait;
        const shows = pageParam === '1' ? weeklyPage1 : weeklyPage2;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(
            shows.map((show, index) => ({
              watcher_count: 1000 - index,
              play_count: 1200 - index,
              collected_count: 0,
              collector_count: 0,
              show,
            })),
          ),
        });
      },
    );
    await page.route(
      (url) => url.pathname === '/shows/trending',
      async (route) => {
        const url = new URL(route.request().url());
        trendingRequests.push(`${url.searchParams.get('page')}:${url.searchParams.get('limit')}`);
        const shows = url.searchParams.get('page') === '1' ? trendingPage1 : trendingPage2;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(
            shows.map((show, index) => ({
              watchers: 500 - index,
              show,
            })),
          ),
        });
      },
    );
    await mockShows(page, [...weeklyPage1, ...weeklyPage2, ...trendingPage1, ...trendingPage2]);

    await page.goto('/shows/add-show');

    await expect(
      page.getByRole('heading', { name: 'Weekly Show 1 (2024)', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Weekly Show 20 (2024)', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Weekly Show 21 (2025)', exact: true }),
    ).toHaveCount(0);
    expect(weeklyRequests).toEqual(['1:20']);

    const loadMoreButton = page.getByRole('button', { name: 'Load more shows' });
    const sentinel = page.locator('t-infinite-scroll .page-sentinel');
    const paginationSpinner = page.locator('t-infinite-scroll t-spinner');
    await expect(loadMoreButton).toHaveCount(0);
    await expect(sentinel).toHaveCount(1);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    await expect(paginationSpinner.locator('mat-spinner')).toBeInViewport();
    await expect(loadMoreButton).toHaveCount(0);

    weeklyPage2Gate.release();

    await expect(
      page.getByRole('heading', { name: 'Weekly Show 21 (2025)', exact: true }),
    ).toBeVisible();
    await expect(paginationSpinner).toHaveCount(0);
    await expect(sentinel).toHaveCount(0);
    await expect(loadMoreButton).toHaveCount(0);
    expect(weeklyRequests).toEqual(['1:20', '2:20']);

    await page.getByText('Trending').click();
    await expect(page).toHaveURL(/slug=trending/);
    await expect(
      page.getByRole('heading', { name: 'Trending Show 1 (2024)', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Trending Show 21 (2025)', exact: true }),
    ).toHaveCount(0);
    expect(trendingRequests).toEqual(['1:20']);

    await expect(loadMoreButton).toHaveCount(0);
    await expect(sentinel).toHaveCount(1);
    await sentinel.scrollIntoViewIfNeeded();

    await expect(
      page.getByRole('heading', { name: 'Trending Show 21 (2025)', exact: true }),
    ).toBeVisible();
    await expect(sentinel).toHaveCount(0);
    await expect(loadMoreButton).toHaveCount(0);
    expect(trendingRequests).toEqual(['1:20', '2:20']);
  });

  test('keeps the list in place when the network name loads', async ({ page }) => {
    void mockTrakt(page, pathEquals('/shows/watched/weekly'), [
      {
        watcher_count: 1000,
        play_count: 1200,
        collected_count: 0,
        collector_count: 0,
        show: breakingBad,
      },
    ]);
    const tmdbGate = createResponseGate();
    await page.route(
      (url) => url.pathname === `/3/tv/${breakingBad.ids.tmdb}`,
      async (route) => {
        await tmdbGate.wait;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ...makeTmdbShow(breakingBad),
            networks: [{ id: 213, name: 'Netflix' }],
          }),
        });
      },
    );

    await page.goto('/shows/add-show');

    const title = page.getByRole('heading', { name: 'Breaking Bad' });
    await expect(title).toBeVisible();
    const titleBefore = await title.boundingBox();

    tmdbGate.release();
    await expect(page.getByText('Netflix')).toBeVisible();

    const titleAfter = await title.boundingBox();
    expect(titleAfter?.y).toBe(titleBefore?.y);
  });

  test('loads trending shows from the trending chip', async ({ page }) => {
    void mockTrakt(page, pathEquals('/shows/trending'), [
      { watchers: 200, show: breakingBad },
      { watchers: 100, show: theWire },
    ]);
    mockShows(page, [breakingBad, theWire]);

    await page.goto('/shows/add-show');
    await page.getByText('Trending').click();

    await expect(page).toHaveURL(/slug=trending/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('searches for a show', async ({ page }) => {
    mockSearch(page, [breakingBad]);
    mockShows(page, [breakingBad]);

    await page.goto('/shows/add-show');
    const searchInput = page.getByLabel('Search shows...');
    await searchInput.fill('Breaking');
    await searchInput.press('Enter');

    await expect(searchInput).not.toBeFocused();
    await expect(page).toHaveURL(/q=Breaking/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test("shows the translated title while the show's TMDB data is still loading", async ({
    page,
  }) => {
    await seedApp(page, { config: { ...defaultConfig(), language: 'de-DE' } });
    const tmdbGate = createResponseGate();
    await page.route(
      (url) => url.pathname === `/3/tv/${breakingBad.ids.tmdb}`,
      async (route) => {
        await tmdbGate.wait;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeTmdbShow(breakingBad)),
        });
      },
    );
    await mockTrakt(page, pathEquals('/search/show'), [searchResult(breakingBad)]);
    await mockTrakt(page, pathEquals('/shows/1/translations/de'), [{ title: 'Breaking Bad (DE)' }]);

    await page.goto('/shows/add-show');
    await page.getByLabel('Search shows...').fill('Breaking');
    await page.getByLabel('Search shows...').press('Enter');

    await expect(page.getByRole('heading', { name: 'Breaking Bad (DE)' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad', exact: true })).toHaveCount(0);

    tmdbGate.release();
    await expect(page.getByRole('heading', { name: 'Breaking Bad (DE)' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad', exact: true })).toHaveCount(0);
  });

  test('adds the searched show to the watchlist', async ({ page }) => {
    mockSearch(page, [breakingBad]);
    mockShows(page, [breakingBad]);
    mockWatchlistAdd(page, breakingBad);
    await mockFirstEpisode(page, breakingBad);

    await page.goto('/shows/add-show');
    await page.getByLabel('Search shows...').fill('Breaking');
    await page.getByLabel('Search shows...').press('Enter');

    await expect(page.getByLabel('Add show')).toBeVisible();
    await page.getByLabel('Add show').click();

    await expect(page.getByLabel('Remove show')).toBeVisible();
  });

  test('removes the searched show from the watchlist', async ({ page }) => {
    await seedApp(page, { watchlist: [makeWatchlistItem(breakingBad)] });
    mockSearch(page, [breakingBad]);
    mockShows(page, [breakingBad]);
    mockWatchlistRemove(page, breakingBad);

    await page.goto('/shows/add-show');
    await page.getByLabel('Search shows...').fill('Breaking');
    await page.getByLabel('Search shows...').press('Enter');

    await expect(page.getByLabel('Remove show')).toBeVisible();
    await page.getByLabel('Remove show').click();

    await expect(page.getByLabel('Add show')).toBeVisible();
  });

  test('loads popular shows from the popular chip', async ({ page }) => {
    void mockTrakt(page, pathEquals('/shows/popular'), [breakingBad, theWire]);
    mockShows(page, [breakingBad, theWire]);

    await page.goto('/shows/add-show');
    await page.getByText('Popular').click();

    await expect(page).toHaveURL(/slug=popular/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('loads recommended shows from the recommended chip', async ({ page }) => {
    void mockTrakt(page, pathEquals('/shows/recommended'), [{ user_count: 8, show: breakingBad }]);
    mockShows(page, [breakingBad]);

    await page.goto('/shows/add-show');
    await page.getByText('Recommended').click();

    await expect(page).toHaveURL(/slug=recommended/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('opens a show from the search results', async ({ page }) => {
    mockSearch(page, [breakingBad]);
    mockShows(page, [breakingBad]);

    await page.goto('/shows/add-show');
    await page.getByLabel('Search shows...').fill('Breaking');
    await page.getByLabel('Search shows...').press('Enter');

    await page.getByRole('heading', { name: 'Breaking Bad' }).click();

    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);
  });

  test('renders no aria-hidden focusable elements and allows tabbing out of the search input', async ({
    page,
  }) => {
    await seedApp(page, { showsWatched: [] });
    await expectAccessibleDiscoverySearch(page, '/shows/add-show');
  });

  test('renders weekly shows immediately while non-English translations are still loading, then updates titles', async ({
    page,
  }) => {
    await seedApp(page, { config: { ...defaultConfig(), language: 'de-DE' } });
    const translationGate = createResponseGate();
    const tmdbGate = createResponseGate();

    await mockTrakt(page, pathEquals('/shows/watched/weekly'), [makeWeeklyEntry(breakingBad)]);
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/translations/de`),
      [{ title: 'Breaking Bad (DE)' }],
      { gate: translationGate.wait },
    );
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad), {
      gate: tmdbGate.wait,
    });

    await page.goto('/shows/add-show');

    await expect(
      page.getByRole('heading', { name: `Breaking Bad (${breakingBad.year})`, exact: true }),
    ).toBeVisible();
    await expect(page.locator('t-spinner')).toHaveCount(0);

    translationGate.release();
    await expect(
      page.getByRole('heading', { name: `Breaking Bad (DE) (${breakingBad.year})`, exact: true }),
    ).toBeVisible();

    tmdbGate.release();
    await expect(
      page.getByRole('heading', { name: `Breaking Bad (DE) (${breakingBad.year})`, exact: true }),
    ).toBeVisible();
  });

  test('persists weekly shows page 1 across reloads and opens the Shows tab without refetching while fresh', async ({
    page,
  }) => {
    await seedApp(page, { showsWatched: [] });
    const weeklyMock = await mockWeeklyShows(page, [breakingBad]);
    await mockShows(page, [breakingBad]);

    await page.goto('/shows/add-show');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    expect(weeklyMock.getRequests()).toBe(1);

    await expect
      .poll(async () => {
        const persisted = await readPersistedQueryCache(page);
        return persisted?.clientState.queries.map((query) => JSON.stringify(query.queryKey)) ?? [];
      })
      .toContain(JSON.stringify(queryKeys.watchedShows()));

    await page.goto('/shows/progress');
    await page.reload();
    await page.getByRole('tab', { name: 'Shows' }).click();

    await expect(page).toHaveURL(/\/shows\/add-show$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.locator('t-spinner')).toHaveCount(0);
    expect(weeklyMock.getRequests()).toBe(1);
  });

  test('prefetches weekly shows when hovering the Shows tab', async ({ page }) => {
    await seedApp(page, { showsWatched: [] });
    const weeklyMock = await mockWeeklyShows(page, [breakingBad]);
    await mockShows(page, [breakingBad]);

    await page.goto('/shows/progress');
    const showsTab = page.getByRole('tab', { name: 'Shows' });
    await showsTab.hover();

    await expect.poll(() => weeklyMock.getRequests()).toBe(1);

    await showsTab.click();
    await expect(page).toHaveURL(/\/shows\/add-show$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    expect(weeklyMock.getRequests()).toBe(1);
  });

  test('morphs the show poster when navigating back to a scrolled second page of weekly shows', async ({
    page,
  }) => {
    const weeklyPage1: Show[] = Array.from({ length: 20 }, (_, index) =>
      makeShow({
        trakt: 1000 + index + 1,
        slug: `weekly-show-${index + 1}`,
        title: `Weekly Show ${index + 1}`,
        year: 2024,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      }),
    );
    const weeklyPage2: Show[] = Array.from({ length: 5 }, (_, index) =>
      makeShow({
        trakt: 1021 + index,
        slug: `weekly-show-${index + 21}`,
        title: `Weekly Show ${index + 21}`,
        year: 2025,
        tmdb: 2021 + index,
        tvdb: 3021 + index,
      }),
    );
    const allShows = [...weeklyPage1, ...weeklyPage2];
    const targetShow = weeklyPage2[0];

    await mockTmdbPosterSizes(page);
    await page.route(
      (url) => url.pathname === '/shows/watched/weekly',
      async (route) => {
        const url = new URL(route.request().url());
        const shows = url.searchParams.get('page') === '1' ? weeklyPage1 : weeklyPage2;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(shows.map((show, index) => makeWeeklyEntry(show, index))),
        });
      },
    );
    await Promise.all(
      allShows.map((show, index) =>
        mockTmdb(
          page,
          pathEquals(`/3/tv/${show.ids.tmdb}`),
          makeTmdbShow(show, { posterPath: `/weekly-poster-${index + 1}.jpg` }),
        ),
      ),
    );
    await mockTrakt(page, pathEquals(`/shows/${targetShow.ids.slug}`), targetShow);
    await mockFirstEpisode(page, targetShow);
    await recordAnimatedTransitionGroups(page);

    await page.goto('/shows/add-show');
    await expect(
      page.getByRole('heading', { name: 'Weekly Show 20 (2024)', exact: true }),
    ).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const targetHeading = page.getByRole('heading', { name: 'Weekly Show 21 (2025)', exact: true });
    await expect(targetHeading).toBeVisible();
    await targetHeading.scrollIntoViewIfNeeded();

    const scrollBeforeClick = await page.evaluate(() => window.scrollY);
    expect(scrollBeforeClick).toBeGreaterThan(0);

    await targetHeading.click();
    await expect(page).toHaveURL(`/shows/s/${targetShow.ids.slug}`);
    await expect(page.getByRole('heading', { name: 'Weekly Show 21' })).toBeVisible();
    await waitForViewTransition(page);

    const transitionsBeforeBack = (await readAnimatedTransitionGroups(page)).length;
    await page.goBack();
    await expect(page).toHaveURL('/shows/add-show');
    await expect(targetHeading).toBeVisible();
    await waitForViewTransition(page);

    const transitions = await readAnimatedTransitionGroups(page);
    expect(transitions.length).toBeGreaterThan(transitionsBeforeBack);
    expect(transitions[transitions.length - 1]).toContain(`show-${targetShow.ids.slug}`);
  });

  test('deduplicates overlapping shows across discovery pages so page-2 back view transitions are not aborted', async ({
    page,
  }) => {
    const weeklyPage1: Show[] = Array.from({ length: 20 }, (_, index) =>
      makeShow({
        trakt: 1000 + index + 1,
        slug: `weekly-overlap-show-${index + 1}`,
        title: `Weekly Overlap Show ${index + 1}`,
        year: 2024,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      }),
    );
    const overlappingShow = weeklyPage1[19];
    const weeklyPage2: Show[] = [
      overlappingShow,
      ...Array.from({ length: 5 }, (_, index) =>
        makeShow({
          trakt: 1021 + index,
          slug: `weekly-overlap-show-${index + 21}`,
          title: `Weekly Overlap Show ${index + 21}`,
          year: 2025,
          tmdb: 2021 + index,
          tvdb: 3021 + index,
        }),
      ),
    ];
    const uniqueShows = [...weeklyPage1, ...weeklyPage2.slice(1)];
    const targetShow = weeklyPage2[2];

    await mockTmdbPosterSizes(page);
    await page.route(
      (url) => url.pathname === '/shows/watched/weekly',
      async (route) => {
        const url = new URL(route.request().url());
        const shows = url.searchParams.get('page') === '1' ? weeklyPage1 : weeklyPage2;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(shows.map((show, index) => makeWeeklyEntry(show, index))),
        });
      },
    );
    await Promise.all(
      uniqueShows.map((show, index) =>
        mockTmdb(
          page,
          pathEquals(`/3/tv/${show.ids.tmdb}`),
          makeTmdbShow(show, { posterPath: `/weekly-overlap-${index + 1}.jpg` }),
        ),
      ),
    );
    await mockTrakt(page, pathEquals(`/shows/${targetShow.ids.slug}`), targetShow);
    await mockFirstEpisode(page, targetShow);
    await recordAnimatedTransitionGroups(page);

    await page.goto('/shows/add-show');
    await expect(
      page.getByRole('heading', { name: 'Weekly Overlap Show 20 (2024)', exact: true }),
    ).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const targetHeading = page.getByRole('heading', {
      name: 'Weekly Overlap Show 22 (2025)',
      exact: true,
    });
    await expect(targetHeading).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Weekly Overlap Show 20 (2024)', exact: true }),
    ).toHaveCount(1);
    await targetHeading.scrollIntoViewIfNeeded();

    await targetHeading.click();
    await expect(page).toHaveURL(`/shows/s/${targetShow.ids.slug}`);
    await expect(page.getByRole('heading', { name: 'Weekly Overlap Show 22' })).toBeVisible();
    await waitForViewTransition(page);

    const transitionsBeforeBack = (await readAnimatedTransitionGroups(page)).length;
    await page.goBack();
    await expect(page).toHaveURL('/shows/add-show');
    await expect(targetHeading).toBeVisible();
    await waitForViewTransition(page);

    const transitions = await readAnimatedTransitionGroups(page);
    expect(transitions.length).toBeGreaterThan(transitionsBeforeBack);
    expect(transitions[transitions.length - 1]).toContain(`show-${targetShow.ids.slug}`);
  });
});

test.describe('Shows discovery (logged out)', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
  });

  test('renders /shows without aria-hidden focusable elements and allows free keyboard navigation', async ({
    page,
  }) => {
    await expectAccessibleDiscoverySearch(page, '/shows');
  });

  test('requests lightweight TMDB show summaries without append_to_response or Authorization preflight on /shows', async ({
    page,
  }) => {
    const tmdbRequests: { url: string; authorization: string | undefined }[] = [];
    await mockTmdbPosterSizes(page);
    await mockTrakt(page, pathEquals('/shows/watched/weekly'), [
      {
        watcher_count: 1000,
        play_count: 1200,
        collected_count: 0,
        collector_count: 0,
        show: breakingBad,
      },
    ]);
    await page.route(`${tmdbBaseUrl}/tv/${breakingBad.ids.tmdb}**`, async (route) => {
      tmdbRequests.push({
        url: route.request().url(),
        authorization: route.request().headers()['authorization'],
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
          networks: [{ id: 1, logo_path: null, name: 'AMC', origin_country: 'US' }],
        }),
      });
    });

    await page.goto('/shows');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByText('AMC')).toBeVisible();
    await expect(page.locator('t-show-list-item img').first()).toHaveAttribute(
      'src',
      /\/bb-poster\.jpg$/,
    );

    expect(tmdbRequests).toHaveLength(1);
    const requestUrl = new URL(tmdbRequests[0].url);
    expect(requestUrl.pathname).toBe(`/3/tv/${breakingBad.ids.tmdb}`);
    expect(requestUrl.searchParams.get('append_to_response')).toBeNull();
    expect(requestUrl.searchParams.get('api_key')).toBeTruthy();
    expect(tmdbRequests[0].authorization).toBeUndefined();
  });
});

const RESPONSIVE_POSTER_CASES: readonly {
  label: string;
  viewport: { width: number; height: number };
  deviceScaleFactor: number;
  posterPath: string;
  expectedSize: string;
  expectedWidth: number;
  unexpectedSize?: string;
}[] = [
  {
    label: '2x mobile',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    posterPath: '/mobile-poster.jpg',
    expectedSize: 'w185',
    expectedWidth: 80,
  },
  {
    label: '1x tablet',
    viewport: { width: 768, height: 1024 },
    deviceScaleFactor: 1,
    posterPath: '/tablet-poster.jpg',
    expectedSize: 'w154',
    expectedWidth: 128,
    unexpectedSize: 'w185',
  },
];

for (const responsiveCase of RESPONSIVE_POSTER_CASES) {
  test.describe(`Responsive Show list posters (${responsiveCase.label})`, () => {
    test.use({
      viewport: responsiveCase.viewport,
      deviceScaleFactor: responsiveCase.deviceScaleFactor,
    });

    test(`loads the matching responsive TMDB poster width on a ${responsiveCase.label} viewport without NgOptimizedImage warnings`, async ({
      page,
    }) => {
      const { posterRequests, ngImageWarnings } = trackPosterRequestsAndImageWarnings(page);

      await blockExternalTraffic(page);
      await mockTmdbPosterSizes(page);
      await mockTrakt(page, pathEquals('/shows/watched/weekly'), [
        {
          watcher_count: 1000,
          play_count: 1200,
          collected_count: 0,
          collector_count: 0,
          show: breakingBad,
        },
      ]);
      await mockTmdbShow(
        page,
        breakingBad,
        makeTmdbShow(breakingBad, { posterPath: responsiveCase.posterPath }),
      );

      await page.goto('/shows');

      await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
      const poster = page.getByRole('img', { name: 'Breaking Bad Poster' });
      await expectLoadedResponsivePoster(poster, {
        posterPath: responsiveCase.posterPath,
        expectedSize: responsiveCase.expectedSize,
        expectedWidth: responsiveCase.expectedWidth,
      });

      expect(posterRequests).toContain(
        `${tmdbImageBaseUrl}/t/p/${responsiveCase.expectedSize}${responsiveCase.posterPath}`,
      );
      if (responsiveCase.unexpectedSize) {
        expect(posterRequests).not.toContain(
          `${tmdbImageBaseUrl}/t/p/${responsiveCase.unexpectedSize}${responsiveCase.posterPath}`,
        );
      }
      expect(ngImageWarnings).toEqual([]);
    });
  });
}
