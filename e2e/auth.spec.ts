import { expect, test } from '@playwright/test';
import { QUERY_CACHE_BUSTER } from '../src/app/shared/query-persistence';
import { LocalStorage } from '../src/types/Enum';
import { blockExternalTraffic } from './helpers/api';
import { breakingBad, makeWatchedShowsSeed } from './helpers/fixtures';
import { readPersistedQueryCache, seedApp } from './helpers/seed';

test.describe('Authentication', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
  });

  test('shows the login page for anonymous visitors', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByRole('button', { name: 'Login to Trakt' })).toBeVisible();
  });

  test('shows an error snackbar when the OAuth redirect fails', async ({ page }) => {
    await page.goto('/redirect?code=invalid');

    await expect(page.getByText('Something went wrong')).toBeVisible();
  });

  test('redirects logged-in users from the login page to the app', async ({ page }) => {
    await seedApp(page);
    await page.goto('/login');

    await expect(page).toHaveURL(/\/shows\/progress$/);
  });

  test('seeds persisted IndexedDB query cache alongside localStorage and clears it on real logout', async ({
    page,
  }) => {
    const watchedSeed = makeWatchedShowsSeed([{ show: breakingBad, completed: 1, aired: 2 }]);
    await seedApp(page, {
      ...watchedSeed,
      queryCache: [{ queryKey: ['persistedTestEntry'], data: { title: 'Breaking Bad' } }],
    });

    await page.goto('/shows/progress');
    await expect(page.getByText('Breaking Bad')).toBeVisible();

    const persistedBeforeLogout = await readPersistedQueryCache(page);
    expect(persistedBeforeLogout?.buster).toBe(QUERY_CACHE_BUSTER);
    expect(persistedBeforeLogout?.clientState.queries[0]?.queryKey).toEqual(['persistedTestEntry']);

    await page.getByLabel('Open menu').click();
    await page.getByRole('menuitem', { name: 'Logout' }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect.poll(() => readPersistedQueryCache(page)).toBeUndefined();

    const storedConfig = await page.evaluate(
      (configKey) => localStorage.getItem(configKey),
      LocalStorage.CONFIG,
    );
    expect(storedConfig).not.toBeNull();
    expect(JSON.parse(storedConfig ?? '{}').lastFetchedAt.sync).toBeNull();
  });

  test('discards persisted IndexedDB query cache when seeded buster is outdated', async ({
    page,
  }) => {
    await seedApp(page, {
      queryCache: [{ queryKey: ['staleEntry'], data: 'old' }],
      queryCacheBuster: 'outdated-buster',
    });

    await page.goto('/shows/progress');

    await expect.poll(() => readPersistedQueryCache(page)).toBeUndefined();
  });
});
