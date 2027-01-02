import { expect, test } from '@playwright/test';
import { queryKeys } from '../src/app/core/query/query-keys';
import {
  blockExternalTraffic,
  mockShowPageApi,
  mockTmdb,
  mockTmdbPosterSizes,
  mockTmdbShow,
  mockTrakt,
  pathEquals,
  traktBaseUrl,
} from './helpers/api';
import { readPersistedQueryCache, seedApp } from './helpers/seed';
import { waitForViewTransition } from './helpers/transitions';
import {
  breakingBad,
  gameOfThrones,
  makeShow,
  makeTmdbShow,
  makeWatchlistItem,
  makeWatchedShowsSeed,
  theWire,
  type Show,
} from './helpers/fixtures';

const watchlistSeed = {
  watchlist: [makeWatchlistItem(breakingBad, 100), makeWatchlistItem(gameOfThrones, 101)],
  ...makeWatchedShowsSeed([{ show: breakingBad }, { show: gameOfThrones }]),
};

test.describe('Watchlist', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await seedApp(page);
  });

  test('shows the empty state for a fresh account', async ({ page }) => {
    await page.goto('/shows/watchlist');

    await expect(page.getByRole('link', { name: 'Add show to watchlist' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toHaveCount(0);
  });

  test('lists watchlist shows with their next episode', async ({ page }) => {
    await seedApp(page, watchlistSeed);
    for (const show of [breakingBad, gameOfThrones]) {
      void mockTmdb(page, pathEquals(`/3/tv/${show.ids.tmdb}`), {
        ...makeTmdbShow(show),
        networks: [{ id: 213, name: 'Netflix' }],
      });
    }

    await page.goto('/shows/watchlist');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Game of Thrones' })).toBeVisible();
    await expect(page.getByText('S01E01').first()).toBeVisible();
    await expect(page.getByText(/10 episodes\s*·\s*Netflix/).first()).toBeVisible();
  });

  test('shows TMDB first air date for unaired watchlist shows and sorts by air date', async ({
    page,
  }) => {
    await seedApp(page, {
      watchlist: [
        makeWatchlistItem(breakingBad, 100),
        makeWatchlistItem(theWire, 101),
        makeWatchlistItem(gameOfThrones, 102),
      ],
    });
    void mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { status: 'Planned', firstAirDate: '2027-06-15' }),
    );
    void mockTmdb(
      page,
      pathEquals(`/3/tv/${theWire.ids.tmdb}`),
      makeTmdbShow(theWire, { status: 'Planned', firstAirDate: '' }),
    );
    void mockTmdb(
      page,
      pathEquals(`/3/tv/${gameOfThrones.ids.tmdb}`),
      makeTmdbShow(gameOfThrones, { status: 'In Production', firstAirDate: '2027-03-01' }),
    );

    await page.goto('/shows/watchlist');

    await expect(page.getByRole('heading', { level: 2 })).toHaveText([
      'Game of Thrones',
      'Breaking Bad',
      'The Wire',
    ]);
    const gameOfThronesRow = page.getByRole('link', { name: /Game of Thrones/ });
    const breakingBadRow = page.getByRole('link', { name: /Breaking Bad/ });
    const theWireRow = page.getByRole('link', { name: /The Wire/ });

    await expect(gameOfThronesRow).toContainText('In Production');
    await expect(gameOfThronesRow).toContainText('1. Mar. 2027 (Mon.)');
    await expect(breakingBadRow).toContainText('Planned');
    await expect(breakingBadRow).toContainText('15. Jun. 2027 (Tue.)');
    await expect(theWireRow).toContainText('Planned');
    await expect(theWireRow).not.toContainText('2027');
  });

  test('shows TMDB S01E01 next_episode_to_air for unaired watchlist shows', async ({ page }) => {
    await seedApp(page, {
      watchlist: [makeWatchlistItem(gameOfThrones, 100), makeWatchlistItem(breakingBad, 101)],
    });
    void mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...makeTmdbShow(breakingBad, { status: 'In Production', firstAirDate: '' }),
      next_episode_to_air: {
        id: 6382650,
        name: 'Episode 1',
        season_number: 1,
        episode_number: 1,
        air_date: '2026-12-25',
        still_path: null,
      },
    });
    void mockTmdb(
      page,
      pathEquals(`/3/tv/${gameOfThrones.ids.tmdb}`),
      makeTmdbShow(gameOfThrones, { status: 'Planned', firstAirDate: '2027-06-15' }),
    );

    await page.goto('/shows/watchlist');

    await expect(page.getByRole('heading', { level: 2 })).toHaveText([
      'Breaking Bad',
      'Game of Thrones',
    ]);
    const breakingBadRow = page.getByRole('link', { name: /Breaking Bad/ });
    const gameOfThronesRow = page.getByRole('link', { name: /Game of Thrones/ });

    await expect(breakingBadRow).toContainText('S01E01 Episode 1');
    await expect(breakingBadRow).toContainText('25. Dec. 2026 (Fri.)');
    await expect(gameOfThronesRow).toContainText('Planned');
    await expect(gameOfThronesRow).toContainText('15. Jun. 2027 (Tue.)');
  });

  test('reads seeded watchlist from IndexedDB across reloads without localStorage writes', async ({
    page,
  }) => {
    let watchlistRequests = 0;
    await page.route(`${traktBaseUrl}/users/me/watchlist/shows**`, (route) => {
      watchlistRequests += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await seedApp(page, watchlistSeed);
    for (const show of [breakingBad, gameOfThrones]) {
      void mockTmdb(page, pathEquals(`/3/tv/${show.ids.tmdb}`), makeTmdbShow(show));
    }

    await page.goto('/shows/watchlist');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Game of Thrones' })).toBeVisible();
    expect(watchlistRequests).toBe(0);

    const legacyWatchlist = await page.evaluate((key) => localStorage.getItem(key), 'watchlist');
    expect(legacyWatchlist).toBeNull();

    const persisted = await readPersistedQueryCache(page);
    const persistedKeys =
      persisted?.clientState.queries.map((query) => JSON.stringify(query.queryKey)) ?? [];
    expect(persistedKeys).toContain(JSON.stringify(queryKeys.watchlist()));

    await page.reload();

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Game of Thrones' })).toBeVisible();
    expect(watchlistRequests).toBe(0);
  });

  test('paginates globally sorted watchlist shows in pages of 20 on scroll', async ({ page }) => {
    const shows: Show[] = Array.from({ length: 25 }, (_, index) =>
      makeShow({
        trakt: 1000 + index + 1,
        slug: `watchlist-show-${index + 1}`,
        title: `Watchlist Show ${index + 1}`,
        year: 2027,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      }),
    );

    const tmdbShows: Record<string, ReturnType<typeof makeTmdbShow>> = {};
    for (const [index, show] of shows.entries()) {
      const day = String(25 - index).padStart(2, '0');
      tmdbShows[String(show.ids.tmdb)] = makeTmdbShow(show, {
        status: 'Planned',
        firstAirDate: `2027-01-${day}`,
      });
    }

    await seedApp(page, {
      watchlist: shows.map((show, index) => makeWatchlistItem(show, 100 + index)),
      tmdbShows,
    });

    await page.goto('/shows/watchlist');

    await expect(
      page.getByRole('heading', { name: 'Watchlist Show 25', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Watchlist Show 6', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Watchlist Show 5', exact: true })).toHaveCount(
      0,
    );

    const sentinel = page.locator('t-infinite-scroll .page-sentinel');
    await expect(sentinel).toHaveCount(1);
    await sentinel.scrollIntoViewIfNeeded();

    await expect(
      page.getByRole('heading', { name: 'Watchlist Show 5', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Watchlist Show 1', exact: true }),
    ).toBeVisible();
    await expect(sentinel).toHaveCount(0);
  });

  test('preserves bottom scroll position when returning from a previous-page show visible at the end of the watchlist', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockTmdbPosterSizes(page);

    const shows: Show[] = Array.from({ length: 22 }, (_, index) =>
      makeShow({
        trakt: 1000 + index + 1,
        slug: `watchlist-scroll-show-${index + 1}`,
        title: `Watchlist Scroll Show ${index + 1}`,
        year: 2027,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      }),
    );

    const tmdbShows: Record<string, ReturnType<typeof makeTmdbShow>> = {};
    for (const [index, show] of shows.entries()) {
      const day = String(index + 1).padStart(2, '0');
      tmdbShows[String(show.ids.tmdb)] = makeTmdbShow(show, {
        status: 'Planned',
        firstAirDate: `2027-01-${day}`,
        posterPath: `/watchlist-${show.ids.tmdb}.jpg`,
      });
    }

    const previousPageShows = [shows[19], shows[18]];
    await seedApp(page, {
      watchlist: shows.map((show, index) => makeWatchlistItem(show, 100 + index)),
      tmdbShows,
    });
    for (const targetShow of previousPageShows) {
      await mockShowPageApi(page, targetShow);
      await mockTmdbShow(page, targetShow, tmdbShows[String(targetShow.ids.tmdb)]);
      await mockTrakt(
        page,
        pathEquals(`/shows/${targetShow.ids.trakt}/seasons/1/episodes/1`),
        {},
        { status: 404 },
      );
    }

    await page.goto('/shows/watchlist');
    await expect(page.getByRole('listitem')).toHaveCount(20);

    await page.locator('t-infinite-scroll .page-sentinel').scrollIntoViewIfNeeded();
    await expect(page.getByRole('listitem')).toHaveCount(22);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    const bottomScrollBefore = await page.evaluate(() => ({
      scrollY: Math.round(window.scrollY),
      distanceFromBottom: Math.round(
        document.documentElement.scrollHeight - (window.scrollY + window.innerHeight),
      ),
    }));
    expect(bottomScrollBefore.distanceFromBottom).toBeLessThanOrEqual(2);

    for (const targetShow of previousPageShows) {
      const targetLink = page.getByRole('link', {
        name: new RegExp(`${targetShow.title}\\b`),
      });
      await expect(targetLink).toBeVisible();
      await targetLink.click();

      await expect(page).toHaveURL(`/shows/s/${targetShow.ids.slug}`);
      await expect(
        page.getByRole('heading', { name: targetShow.title, exact: true }),
      ).toBeVisible();
      await waitForViewTransition(page);

      await page.goBack();
      await expect(page).toHaveURL('/shows/watchlist');
      await waitForViewTransition(page);

      await expect
        .poll(() =>
          page.evaluate(() => ({
            scrollY: Math.round(window.scrollY),
            distanceFromBottom: Math.round(
              document.documentElement.scrollHeight - (window.scrollY + window.innerHeight),
            ),
            itemCount: document.querySelectorAll('[role="listitem"]').length,
          })),
        )
        .toEqual({
          scrollY: bottomScrollBefore.scrollY,
          distanceFromBottom: bottomScrollBefore.distanceFromBottom,
          itemCount: 22,
        });
    }
  });
});
