import { expect, test } from '@playwright/test';
import { blockExternalTraffic, mockTmdb, pathEquals } from './helpers/api';
import { seedApp } from './helpers/seed';
import {
  breakingBad,
  gameOfThrones,
  makeTmdbShow,
  makeWatchlistItem,
  makeWatchedShowsSeed,
  theWire,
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
});
