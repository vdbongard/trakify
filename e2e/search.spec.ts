import { expect, test } from '@playwright/test';
import {
  expectNoAriaHiddenFocusableElements,
  expectNoSearchFieldFocusTrapAnchors,
} from './helpers/a11y';
import {
  blockExternalTraffic,
  mockShowPageApi,
  mockTmdb,
  pathEquals,
  tmdbBaseUrl,
} from './helpers/api';
import { seedApp } from './helpers/seed';
import {
  clearRecordedViewTransitions,
  readRecordedViewTransitions,
  recordViewTransitions,
  waitForViewTransition,
} from './helpers/transitions';
import {
  breakingBad,
  defaultConfig,
  makeShow,
  makeShowProgress,
  makeShowWatched,
  makeTmdbShow,
  makeWatchlistItem,
  theWire,
  type Show,
} from './helpers/fixtures';
import { Theme } from '../src/types/Enum';

test.describe('Search', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await seedApp(page, {
      showsWatched: [makeShowWatched(breakingBad)],
      watchlist: [makeWatchlistItem(theWire)],
    });
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));
    await mockTmdb(page, pathEquals(`/3/tv/${theWire.ids.tmdb}`), makeTmdbShow(theWire));
  });

  test('focuses the search input on load', async ({ page }) => {
    await page.goto('/shows/search');

    await expect(page.getByRole('searchbox', { name: 'Search added shows...' })).toBeFocused();
  });

  test('focuses the search input when navigating from the header search action', async ({
    page,
  }) => {
    await page.goto('/shows/progress');

    await page.getByLabel('Search icon').click();

    await expect(page).toHaveURL(/\/shows\/search$/);
    await expect(page.getByRole('searchbox', { name: 'Search added shows...' })).toBeFocused();
  });

  test('renders no aria-hidden focusable elements and allows tabbing out of the search input', async ({
    page,
  }) => {
    await page.goto('/shows/search?q=Breaking');

    const searchInput = page.getByRole('searchbox', { name: 'Search added shows...' });
    await expect(searchInput).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expectNoAriaHiddenFocusableElements(page);
    await expectNoSearchFieldFocusTrapAnchors(page, searchInput);

    await page.keyboard.press('Tab');
    await expect(searchInput).not.toBeFocused();

    await searchInput.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(searchInput).not.toBeFocused();
  });

  test('filters added shows as you type and blurs on enter', async ({ page }) => {
    await page.goto('/shows/search');

    const searchInput = page.getByRole('searchbox', { name: 'Search added shows...' });
    await expect(searchInput).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The Wire' })).toBeVisible();

    await searchInput.fill('Breaking');

    await expect(page).toHaveURL(/q=Breaking/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The Wire' })).toHaveCount(0);

    await searchInput.press('Enter');
    await expect(searchInput).not.toBeFocused();
  });

  test('shows added shows initially for an empty query instead of the empty state', async ({
    page,
  }) => {
    await page.goto('/shows/search');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The Wire' })).toBeVisible();
    await expect(page.getByText('No shows to display.')).toHaveCount(0);
  });

  test('loads added shows in pages of 20 and appends the next page on scroll', async ({ page }) => {
    const shows: Show[] = Array.from({ length: 45 }, (_, index) =>
      makeShow({
        trakt: 1000 + index + 1,
        slug: `added-show-${index + 1}`,
        title: `Added Show ${index + 1}`,
        year: 2024,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      }),
    );
    const requestedTmdbIds: number[] = [];

    await seedApp(page, {
      showsWatched: shows.slice(0, 30).map((show) => makeShowWatched(show)),
      watchlist: shows.slice(30).map((show) => makeWatchlistItem(show)),
    });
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

    await page.goto('/shows/search');

    await expect(page.getByRole('heading', { name: 'Added Show 1', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Added Show 20', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Added Show 21', exact: true })).toHaveCount(0);
    await expect(page.getByText('No shows to display.')).toHaveCount(0);
    await expect.poll(() => requestedTmdbIds.length).toBe(20);
    expect(requestedTmdbIds.every((id) => id <= 2020)).toBe(true);

    const sentinel = page.locator('t-infinite-scroll .page-sentinel');
    await expect(sentinel).toHaveCount(1);
    await sentinel.scrollIntoViewIfNeeded();

    await expect(page.getByRole('heading', { name: 'Added Show 21', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Added Show 40', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Added Show 41', exact: true })).toHaveCount(0);
    await expect(sentinel).toHaveCount(1);
    await expect.poll(() => requestedTmdbIds.length).toBe(40);
    expect(requestedTmdbIds.every((id) => id <= 2040)).toBe(true);

    await sentinel.scrollIntoViewIfNeeded();

    await expect(page.getByRole('heading', { name: 'Added Show 41', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Added Show 45', exact: true })).toBeVisible();
    await expect(sentinel).toHaveCount(0);
    await expect.poll(() => requestedTmdbIds.length).toBe(45);
  });

  test('finds an added show by title', async ({ page }) => {
    await page.goto('/shows/search?q=Breaking');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('shows no results when nothing matches', async ({ page }) => {
    await page.goto('/shows/search?q=zzzz');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toHaveCount(0);
    await expect(page.getByText('No shows to display.')).toBeVisible();
  });

  test('skips view transitions while typing in local search and runs one when opening a show on desktop', async ({
    page,
  }) => {
    await recordViewTransitions(page);
    await mockShowPageApi(page, breakingBad, makeShowProgress(breakingBad));

    await page.goto('/shows/progress');
    await page.getByLabel('Search icon').click();
    await expect(page).toHaveURL(/\/shows\/search$/);
    await waitForViewTransition(page);

    const searchInput = page.getByRole('searchbox', { name: 'Search added shows...' });
    await expect(searchInput).toBeFocused();
    await clearRecordedViewTransitions(page);

    await searchInput.pressSequentially('Break');
    await expect(page).toHaveURL(/q=Break$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await waitForViewTransition(page);

    await expect
      .poll(async () => {
        const transitions = await readRecordedViewTransitions(page);
        return transitions.length > 0 && transitions.every((entry) => entry.skipped);
      })
      .toBe(true);

    await clearRecordedViewTransitions(page);

    await page.getByRole('link', { name: /Breaking Bad/ }).click();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad', level: 1 })).toBeVisible();
    await waitForViewTransition(page);

    await expect.poll(() => readRecordedViewTransitions(page)).toEqual([{ skipped: false }]);
  });
});

test.describe('Search on mobile touch devices', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
  });

  test('skips the view transition when opening a show after local search while keeping dark root surfaces painted', async ({
    page,
  }) => {
    await blockExternalTraffic(page);
    await recordViewTransitions(page);
    await seedApp(page, {
      showsWatched: [makeShowWatched(breakingBad)],
      watchlist: [makeWatchlistItem(theWire)],
      config: { ...defaultConfig(), theme: Theme.DARK, viewTransitions: true },
    });
    await mockShowPageApi(page, breakingBad, makeShowProgress(breakingBad));
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));
    await mockTmdb(page, pathEquals(`/3/tv/${theWire.ids.tmdb}`), makeTmdbShow(theWire));

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await waitForViewTransition(page);

    const surfaces = await page.evaluate(() => ({
      htmlBackground: getComputedStyle(document.documentElement).backgroundColor,
      bodyBackground: getComputedStyle(document.body).backgroundColor,
    }));
    expect(surfaces).toEqual({
      htmlBackground: 'rgb(8, 16, 12)',
      bodyBackground: 'rgb(8, 16, 12)',
    });

    await clearRecordedViewTransitions(page);
    await page.getByRole('link', { name: /Breaking Bad/ }).click();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad', level: 1 })).toBeVisible();
    await waitForViewTransition(page);
    await expect.poll(() => readRecordedViewTransitions(page)).toEqual([{ skipped: false }]);

    await page.getByLabel('Search icon').click();
    await expect(page).toHaveURL(/\/shows\/search$/);
    await waitForViewTransition(page);

    const searchInput = page.getByRole('searchbox', { name: 'Search added shows...' });
    await expect(searchInput).toBeFocused();

    await searchInput.pressSequentially('Break');
    await expect(page).toHaveURL(/q=Break$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await clearRecordedViewTransitions(page);
    await page.getByRole('link', { name: /Breaking Bad/ }).click();
    await expect(page).toHaveURL(/\/shows\/s\/breaking-bad$/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad', level: 1 })).toBeVisible();

    await expect.poll(() => readRecordedViewTransitions(page)).toEqual([{ skipped: true }]);
  });
});
