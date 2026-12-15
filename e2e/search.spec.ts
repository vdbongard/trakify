import { expect, test } from '@playwright/test';
import {
  expectNoAriaHiddenFocusableElements,
  expectNoSearchFieldFocusTrapAnchors,
} from './helpers/a11y';
import { blockExternalTraffic, mockTmdb, pathEquals } from './helpers/api';
import { seedApp } from './helpers/seed';
import { breakingBad, makeShowWatched, makeTmdbShow } from './helpers/fixtures';

test.describe('Search', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await seedApp(page, {
      showsWatched: [makeShowWatched(breakingBad)],
    });
    void mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));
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
    await searchInput.fill('Breaking');

    await expect(page).toHaveURL(/q=Breaking/);
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await searchInput.press('Enter');
    await expect(searchInput).not.toBeFocused();
  });

  test('shows no results for an empty query', async ({ page }) => {
    await page.goto('/shows/search');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toHaveCount(0);
  });

  test('finds an added show by title', async ({ page }) => {
    await page.goto('/shows/search?q=Breaking');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('shows no results when nothing matches', async ({ page }) => {
    await page.goto('/shows/search?q=zzzz');

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toHaveCount(0);
  });
});
