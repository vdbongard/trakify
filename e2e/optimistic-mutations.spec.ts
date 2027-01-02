import { expect, test } from '@playwright/test';
import { queryKeys } from '../src/app/core/query/query-keys';
import {
  blockExternalTraffic,
  createResponseGate,
  mockShowPageApi,
  mockTmdb,
  mockTrakt,
  pathEquals,
  traktBaseUrl,
} from './helpers/api';
import { seedApp } from './helpers/seed';
import {
  breakingBad,
  makeEpisode,
  makeEpisodeFull,
  makeHistoryPlay,
  makeList,
  makeListItem,
  makeShowProgress,
  makeShowWatched,
  makeTmdbShow,
  makeWatchlistItem,
  makeWatchedShowsSeed,
  theWire,
  type Stats,
} from './helpers/fixtures';

function makeStats(episodesWatched: number): Stats {
  return {
    movies: { plays: 0, watched: 0, minutes: 0, collected: 0, ratings: 0, comments: 0 },
    shows: { watched: 1, collected: 0, ratings: 0, comments: 0 },
    seasons: { ratings: 0, comments: 0 },
    episodes: {
      plays: episodesWatched,
      watched: episodesWatched,
      minutes: episodesWatched * 45,
      collected: 0,
      ratings: 0,
      comments: 0,
    },
    network: { friends: 0, followers: 0, following: 0 },
    ratings: {
      total: 0,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0 },
    },
  };
}

const episode1 = makeEpisodeFull(breakingBad, { season: 1, number: 1, title: 'Pilot' });
const episode2 = makeEpisodeFull(breakingBad, {
  season: 1,
  number: 2,
  title: "Cat's in the Bag",
});

test.describe('Optimistic mutations and rollback', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
  });

  test('rolls back an episode mark-as-seen when Trakt returns HTTP 500', async ({ page }) => {
    const historyGate = createResponseGate();
    const firstEpisode = makeEpisode(breakingBad, { season: 1, number: 1, title: 'Pilot' });

    await seedApp(page, {
      ...makeWatchedShowsSeed([{ show: breakingBad, completed: 0, next: firstEpisode }]),
      showsEpisodes: { [`${breakingBad.ids.trakt}-1-1`]: episode1 },
    });
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, { completed: 0, nextEpisode: firstEpisode }),
    );
    await mockTrakt(page, pathEquals('/shows/1/seasons/1'), [episode1, episode2]);
    await page.route(`${traktBaseUrl}/sync/history`, async (route) => {
      await historyGate.wait;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'server error' }),
      });
    });

    await page.goto('/shows/s/breaking-bad/season/1/episode/1');

    const markSeen = page.getByRole('button', { name: 'Mark as seen' });
    await expect(markSeen).toBeEnabled();

    await markSeen.click();
    await expect(markSeen).toBeDisabled();

    historyGate.release();

    await expect(
      page.getByText('The server is having problems. Please try again in a moment.').first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark as seen' })).toBeEnabled();
  });

  test('coalesces rapid season episode clicks into one Trakt POST and rolls all of them back on error', async ({
    page,
  }) => {
    const historyGate = createResponseGate();
    const firstEpisode = makeEpisode(breakingBad, { season: 1, number: 1, title: 'Pilot' });
    const historyPayloads: unknown[] = [];

    await seedApp(page, {
      ...makeWatchedShowsSeed([{ show: breakingBad, completed: 0, next: firstEpisode }]),
      showsEpisodes: { [`${breakingBad.ids.trakt}-1-1`]: episode1 },
    });
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, { completed: 0, nextEpisode: firstEpisode }),
    );
    await mockTrakt(page, pathEquals('/shows/1/seasons/1'), [episode1, episode2]);
    await mockTrakt(page, pathEquals('/shows/1/seasons'), [
      { number: 1, ids: { trakt: 1001 }, title: 'Season 1' },
    ]);
    await page.route(`${traktBaseUrl}/sync/history`, async (route) => {
      historyPayloads.push(route.request().postDataJSON());
      await historyGate.wait;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'batch failed' }),
      });
    });

    await page.goto('/shows/s/breaking-bad/season/1');

    const checkboxes = page.locator('t-season-episode-item mat-checkbox input[type="checkbox"]');
    await expect(checkboxes).toHaveCount(2);
    await expect(checkboxes.nth(0)).not.toBeChecked();
    await expect(checkboxes.nth(1)).not.toBeChecked();

    await checkboxes.nth(0).click();
    await expect(checkboxes.nth(0)).toBeChecked();
    await checkboxes.nth(1).click();
    await expect(checkboxes.nth(1)).toBeChecked();

    await expect.poll(() => historyPayloads.length).toBe(1);
    expect(historyPayloads[0]).toMatchObject({
      episodes: [{ ids: episode1.ids }, { ids: episode2.ids }],
    });

    historyGate.release();

    await expect(
      page.getByText('The server is having problems. Please try again in a moment.').first(),
    ).toBeVisible();
    await expect(checkboxes.nth(0)).not.toBeChecked();
    await expect(checkboxes.nth(1)).not.toBeChecked();
  });

  test('rolls back optimistic watchlist removal when Trakt returns HTTP 500', async ({ page }) => {
    const removeGate = createResponseGate();
    await seedApp(page, {
      watchlist: [makeWatchlistItem(breakingBad, 100)],
    });
    await mockShowPageApi(page, breakingBad);
    await page.route(`${traktBaseUrl}/sync/watchlist/remove`, async (route) => {
      await removeGate.wait;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'watchlist remove failed' }),
      });
    });

    await page.goto('/shows/s/breaking-bad');
    await expect(page.getByRole('button', { name: 'Remove from watchlist' })).toBeVisible();

    await page.getByRole('button', { name: 'Remove from watchlist' }).click();

    await expect(page.getByRole('button', { name: 'Add to watchlist' })).toBeVisible();

    removeGate.release();

    await expect(
      page.getByText('The server is having problems. Please try again in a moment.').first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove from watchlist' })).toBeVisible();
  });

  test('rolls back optimistic hidden show toggle when Trakt returns HTTP 500', async ({ page }) => {
    const hideGate = createResponseGate();
    await seedApp(page, makeWatchedShowsSeed([{ show: breakingBad }]));
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));
    await page.route(`${traktBaseUrl}/users/hidden/progress_watched`, async (route) => {
      await hideGate.wait;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'hide failed' }),
      });
    });

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Hide show' }).click();

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toHaveCount(0);

    hideGate.release();

    await expect(
      page.getByText('The server is having problems. Please try again in a moment.').first(),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('invalidates History (trimmed to page 1) and Statistics after marking an episode as seen', async ({
    page,
  }) => {
    const firstEpisode = makeEpisode(breakingBad, { season: 1, number: 1, title: 'Pilot' });
    const historyPagesRequested: string[] = [];
    let statsRequests = 0;

    await seedApp(page, {
      ...makeWatchedShowsSeed([{ show: breakingBad, completed: 0, next: firstEpisode }]),
      showsEpisodes: { [`${breakingBad.ids.trakt}-1-1`]: episode1 },
      queryCache: [
        {
          queryKey: queryKeys.history(),
          data: {
            pages: [
              [makeHistoryPlay(breakingBad, { id: 1, season: 1, number: 1, title: 'Old Play' })],
              [makeHistoryPlay(breakingBad, { id: 2, season: 1, number: 2, title: 'Page 2 Play' })],
            ],
            pageParams: [1, 2],
          },
        },
        {
          queryKey: queryKeys.stats(),
          data: makeStats(1),
        },
      ],
    });
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, { completed: 0, nextEpisode: firstEpisode }),
    );
    await mockTrakt(page, pathEquals('/shows/1/seasons/1'), [episode1, episode2]);
    await mockTrakt(
      page,
      pathEquals('/sync/history'),
      { added: { episodes: 1 }, not_found: { episodes: [] } },
      { method: 'POST' },
    );
    await page.route(`${traktBaseUrl}/users/me/history/episodes**`, async (route) => {
      const pageParam = new URL(route.request().url()).searchParams.get('page') ?? '1';
      historyPagesRequested.push(pageParam);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          makeHistoryPlay(breakingBad, { id: 99, season: 1, number: 1, title: 'Pilot' }),
        ]),
      });
    });
    await page.route(`${traktBaseUrl}/users/me/stats`, async (route) => {
      statsRequests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeStats(2)),
      });
    });

    await page.goto('/shows/s/breaking-bad/season/1/episode/1');
    const addHistoryResponse = page.waitForResponse(
      (res) => res.url().includes('/sync/history') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Mark as seen' }).click();
    await expect(page.getByRole('button', { name: 'Mark as unseen' })).toBeVisible();
    await addHistoryResponse;

    await page.getByRole('link', { name: 'Shows' }).click();
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page).toHaveURL(/\/shows\/history$/);
    await expect(page.getByText('Pilot')).toBeVisible();
    expect(historyPagesRequested).toEqual(['1']);

    await page.getByRole('link', { name: 'Statistics' }).click();
    await expect(page).toHaveURL(/\/statistics$/);
    await expect.poll(() => statsRequests).toBe(1);
  });

  test('rolls back optimistic show removal when Trakt returns HTTP 500', async ({ page }) => {
    const removeGate = createResponseGate();
    await seedApp(page, makeWatchedShowsSeed([{ show: breakingBad }]));
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));
    await page.route(`${traktBaseUrl}/sync/history/remove`, async (route) => {
      await removeGate.wait;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'remove show failed' }),
      });
    });

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Remove show' }).click();
    await page.getByRole('button', { name: 'Remove', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toHaveCount(0);

    removeGate.release();

    await expect(
      page.getByText('The server is having problems. Please try again in a moment.').first(),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('rolls back optimistic list creation when Trakt returns HTTP 500', async ({ page }) => {
    const createGate = createResponseGate();
    await seedApp(page, {
      lists: [
        {
          ...makeList(breakingBad),
          name: 'Keep watching',
          ids: { slug: 'keep-watching', trakt: 11 },
        },
      ],
      listItems: {
        '11': [makeListItem(breakingBad, 1)],
      },
      tmdbShows: {
        [breakingBad.ids.tmdb!]: makeTmdbShow(breakingBad),
      },
    });
    await page.route(`${traktBaseUrl}/users/me/lists`, async (route) => {
      if (route.request().method() !== 'POST') {
        await route.fallback();
        return;
      }
      await createGate.wait;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'create list failed' }),
      });
    });

    await page.goto('/lists');
    await expect(page.getByRole('tab', { name: 'Keep watching' })).toBeVisible();

    await page.getByRole('button', { name: 'Create list' }).click();
    await page.getByLabel('List name').fill('Weekend Binge');
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    await expect(page.getByRole('tab', { name: 'Weekend Binge' })).toBeVisible();

    createGate.release();

    await expect(
      page.getByText('The server is having problems. Please try again in a moment.').first(),
    ).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Weekend Binge' })).toHaveCount(0);
  });

  test('rolls back optimistic list item edits when Trakt returns HTTP 500', async ({ page }) => {
    const updateGate = createResponseGate();
    await seedApp(page, {
      showsWatched: [makeShowWatched(breakingBad), makeShowWatched(theWire)],
      lists: [
        {
          ...makeList(breakingBad),
          name: 'Keep watching',
          ids: { slug: 'keep-watching', trakt: 11 },
        },
      ],
      listItems: {
        '11': [makeListItem(breakingBad, 1)],
      },
      tmdbShows: {
        [breakingBad.ids.tmdb!]: makeTmdbShow(breakingBad),
        [theWire.ids.tmdb!]: makeTmdbShow(theWire),
      },
    });
    await page.route(`${traktBaseUrl}/users/me/lists/11/items**`, async (route) => {
      await updateGate.wait;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'list items update failed' }),
      });
    });

    await page.goto('/lists');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.getByRole('button', { name: 'Add list items' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: /The Wire/ }).check();
    await dialog.getByRole('checkbox', { name: /Breaking Bad/ }).uncheck();
    await dialog.getByRole('button', { name: 'Ok' }).click();

    await expect(page.getByRole('heading', { name: 'The Wire' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toHaveCount(0);

    updateGate.release();

    await expect(
      page.getByText('The server is having problems. Please try again in a moment.').first(),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The Wire' })).toHaveCount(0);
  });
});
