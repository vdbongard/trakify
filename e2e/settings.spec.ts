import { expect, test } from '@playwright/test';
import { blockExternalTraffic, mockTrakt, pathEquals } from './helpers/api';
import { makeLastActivity } from './helpers/fixtures';
import { seedApp } from './helpers/seed';
import {
  clearRecordedViewTransitions,
  readRecordedViewTransitions,
  recordViewTransitions,
  waitForViewTransition,
} from './helpers/transitions';

test.describe('Settings page', () => {
  test('is accessible when logged out, hides Sync, and persists preference changes across reloads', async ({
    page,
  }) => {
    await blockExternalTraffic(page);
    await page.goto('/about');

    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page).toHaveTitle('Settings - Trakify');

    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Preferences' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'App' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sync' })).toHaveCount(0);

    await page.getByRole('radio', { name: 'Dark' }).click();
    await page.getByRole('combobox', { name: 'Language' }).click();
    await page.getByRole('option', { name: 'Deutsch' }).click();

    const viewTransitionsToggle = page.getByRole('switch', { name: 'View transitions' });
    await expect(viewTransitionsToggle).toBeChecked();
    await viewTransitionsToggle.click();
    await expect(viewTransitionsToggle).not.toBeChecked();

    const rippleEffectToggle = page.getByRole('switch', { name: 'Ripple effect' });
    await expect(rippleEffectToggle).toBeChecked();
    await page.getByText('Ripple effect', { exact: true }).click();
    await expect(rippleEffectToggle).not.toBeChecked();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('no-ripple')))
      .toBe(true);

    const preventOverscrollToggle = page.getByRole('switch', { name: 'Prevent overscroll' });
    await expect(preventOverscrollToggle).toBeChecked();
    await expect
      .poll(() =>
        page.evaluate(() => ({
          html: getComputedStyle(document.documentElement).overscrollBehavior,
          body: getComputedStyle(document.body).overscrollBehavior,
        })),
      )
      .toEqual({ html: 'none', body: 'none' });

    await page
      .getByText('Disable pull-to-refresh and overscroll bounce when scrolling past the edge.')
      .click();
    await expect(preventOverscrollToggle).not.toBeChecked();
    await expect
      .poll(() =>
        page.evaluate(() => ({
          html: getComputedStyle(document.documentElement).overscrollBehavior,
          body: getComputedStyle(document.body).overscrollBehavior,
        })),
      )
      .toEqual({ html: 'auto', body: 'auto' });

    await page.reload();

    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.value))
      .toContain('dark-theme');
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await expect(page.getByRole('combobox', { name: 'Language' })).toContainText('Deutsch');
    await expect(page.getByRole('switch', { name: 'View transitions' })).not.toBeChecked();
    await expect(page.getByRole('switch', { name: 'Ripple effect' })).not.toBeChecked();
    await expect(page.getByRole('switch', { name: 'Prevent overscroll' })).not.toBeChecked();
    await expect
      .poll(() =>
        page.evaluate(() => ({
          noRipple: document.documentElement.classList.contains('no-ripple'),
          htmlOverscroll: getComputedStyle(document.documentElement).overscrollBehavior,
          bodyOverscroll: getComputedStyle(document.body).overscrollBehavior,
        })),
      )
      .toEqual({ noRipple: true, htmlOverscroll: 'auto', bodyOverscroll: 'auto' });

    const storedConfig = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('config') ?? '{}'),
    );
    expect(storedConfig.theme).toBe('dark-theme');
    expect(storedConfig.language).toBe('de-DE');
    expect(storedConfig.viewTransitions).toBe(false);
    expect(storedConfig.rippleEffect).toBe(false);
    expect(storedConfig.preventOverscroll).toBe(false);
  });

  test('skips router view transitions when disabled and persists across reloads', async ({
    page,
  }) => {
    await blockExternalTraffic(page);
    await recordViewTransitions(page);

    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await waitForViewTransition(page);

    await clearRecordedViewTransitions(page);

    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('menuitem', { name: 'About' }).click();
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.getByRole('heading', { name: 'About', level: 1 })).toBeVisible();
    await waitForViewTransition(page);

    await expect.poll(() => readRecordedViewTransitions(page)).toEqual([{ skipped: false }]);

    // Navigate back to /settings, disable view transitions, then navigate to /about.
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await waitForViewTransition(page);

    await page.getByRole('switch', { name: 'View transitions' }).click();
    await expect(page.getByRole('switch', { name: 'View transitions' })).not.toBeChecked();

    await clearRecordedViewTransitions(page);

    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('menuitem', { name: 'About' }).click();
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.getByRole('heading', { name: 'About', level: 1 })).toBeVisible();

    await expect.poll(() => readRecordedViewTransitions(page)).toEqual([{ skipped: true }]);

    // After reload, disabled preference still skips view transitions.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'About', level: 1 })).toBeVisible();
    await waitForViewTransition(page);

    await clearRecordedViewTransitions(page);

    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

    await expect.poll(() => readRecordedViewTransitions(page)).toEqual([{ skipped: true }]);
  });

  test('shows Sync actions when logged in and supports Sync new and Refresh', async ({ page }) => {
    const lastActivity = makeLastActivity();
    await blockExternalTraffic(page);
    await seedApp(page, {
      showsWatched: [],
      showsProgress: {},
      showsProgressOverview: {},
      showsEpisodes: {},
      tmdbShows: {},
      favorites: [],
      showsHidden: [],
      watchlist: [],
      lists: [],
      lastActivity,
    });
    await mockTrakt(page, pathEquals('/sync/last_activities'), lastActivity);
    await mockTrakt(page, pathEquals('/sync/watched/shows'), []);
    await mockTrakt(page, pathEquals('/users/hidden/progress_watched'), []);
    await mockTrakt(page, pathEquals('/sync/watchlist/shows'), []);
    await mockTrakt(page, pathEquals('/users/me/lists'), []);
    await mockTrakt(page, pathEquals('/sync/progress/watched'), []);

    await page.goto('/settings');

    await expect(page.getByRole('heading', { name: 'Sync' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sync new' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sync all' })).toBeVisible();

    await page.getByRole('button', { name: 'Sync new' }).click();
    await expect(page.getByText('Sync complete')).toBeVisible();

    // Verify Refresh triggers a document reload.
    await page.evaluate(() => {
      (window as unknown as { settingsReloadMarker?: boolean }).settingsReloadMarker = true;
    });
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Refresh' }).click(),
    ]);
    const markerAfterReload = await page.evaluate(
      () => (window as unknown as { settingsReloadMarker?: boolean }).settingsReloadMarker,
    );
    expect(markerAfterReload).toBeUndefined();
  });
});
