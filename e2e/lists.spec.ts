import { expect, test } from '@playwright/test';
import { queryKeys } from '../src/app/core/query/query-keys';
import {
  blockExternalTraffic,
  mockTrakt,
  pathEquals,
  tmdbBaseUrl,
  traktBaseUrl,
} from './helpers/api';
import { readPersistedQueryCache, seedApp } from './helpers/seed';
import {
  breakingBad,
  makeList,
  makeListItem,
  makeShow,
  makeShowWatched,
  makeTmdbShow,
  theWire,
  type Show,
} from './helpers/fixtures';

test.describe('Lists', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await seedApp(page);
  });

  test('shows the empty state for an account without lists', async ({ page }) => {
    await page.goto('/lists');

    await expect(page.getByText('No list added.')).toBeVisible();
  });

  test('lists the shows inside a personal list', async ({ page }) => {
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

    await page.goto('/lists');

    await expect(page.getByRole('tab', { name: 'Keep watching' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
  });

  test('navigates between lists', async ({ page }) => {
    await seedApp(page, {
      lists: [
        {
          ...makeList(breakingBad),
          name: 'First list',
          ids: { slug: 'first-list', trakt: 11 },
        },
        {
          ...makeList(theWire),
          name: 'Second list',
          ids: { slug: 'second-list', trakt: 12 },
        },
      ],
      listItems: {
        '11': [makeListItem(breakingBad, 1)],
        '12': [makeListItem(theWire, 2)],
      },
      tmdbShows: {
        [breakingBad.ids.tmdb!]: makeTmdbShow(breakingBad),
        [theWire.ids.tmdb!]: makeTmdbShow(theWire),
      },
    });

    await page.goto('/lists');

    await expect(page.getByRole('tab', { name: 'First list' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await page.getByRole('tab', { name: 'Second list' }).click();

    await expect(page).toHaveURL(/slug=second-list/);
    await expect(page.getByRole('heading', { name: 'The Wire' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toHaveCount(0);
  });

  test('adds and removes list items through the dialog', async ({ page }) => {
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
        '11': [makeListItem(breakingBad, 9)],
      },
    });
    void mockTrakt(
      page,
      pathEquals('/users/me/lists/11/items'),
      {
        added: { movies: [], episodes: [], shows: [{ ids: theWire.ids }] },
        already_in_list: { movies: [], episodes: [], shows: [] },
        not_found: { movies: [], episodes: [], shows: [] },
      },
      { method: 'POST' },
    );
    void mockTrakt(
      page,
      pathEquals('/users/me/lists/11/items/remove'),
      {
        removed: { movies: [], episodes: [], shows: [{ ids: breakingBad.ids }] },
        not_found: { movies: [], episodes: [], shows: [] },
      },
      { method: 'POST' },
    );

    await page.goto('/lists');

    await page.getByRole('button', { name: 'Add list items' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Manage list items')).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: /Breaking Bad/ })).toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: /The Wire/ })).not.toBeChecked();

    const addResponsePromise = page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().endsWith('/users/me/lists/11/items'),
    );
    const removeResponsePromise = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' && res.url().endsWith('/users/me/lists/11/items/remove'),
    );

    await dialog.getByRole('checkbox', { name: /The Wire/ }).check();
    await dialog.getByRole('checkbox', { name: /Breaking Bad/ }).uncheck();
    await dialog.getByRole('button', { name: 'Ok' }).click();

    const [addResponse, removeResponse] = await Promise.all([
      addResponsePromise,
      removeResponsePromise,
    ]);
    expect(addResponse.ok()).toBe(true);
    expect(removeResponse.ok()).toBe(true);
  });

  test('reads seeded lists and numeric-id list items from IndexedDB across reloads without localStorage writes', async ({
    page,
  }) => {
    let listRequests = 0;
    await page.route(`${traktBaseUrl}/users/me/lists**`, (route) => {
      listRequests += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await seedApp(page, {
      showsWatched: [],
      lists: [
        {
          ...makeList(breakingBad),
          name: 'First list',
          ids: { slug: 'first-list', trakt: 11 },
        },
        {
          ...makeList(theWire),
          name: 'Numeric slug list',
          ids: { slug: '1', trakt: 22 },
        },
      ],
      listItems: {
        '11': [makeListItem(breakingBad, 1)],
        [String(22)]: [makeListItem(theWire, 2)],
      },
      tmdbShows: {
        [breakingBad.ids.tmdb!]: makeTmdbShow(breakingBad),
        [theWire.ids.tmdb!]: makeTmdbShow(theWire),
      },
    });

    await page.goto('/lists?slug=1');

    await expect(page).toHaveURL(/slug=1/);
    await expect(page.getByRole('heading', { name: 'The Wire' })).toBeVisible();
    expect(listRequests).toBe(0);

    const legacyKeys = await page.evaluate(
      (keys) => keys.map((key) => localStorage.getItem(key)),
      ['lists', 'listItems'],
    );
    expect(legacyKeys).toEqual([null, null]);

    const persisted = await readPersistedQueryCache(page);
    const persistedKeys =
      persisted?.clientState.queries.map((query) => JSON.stringify(query.queryKey)) ?? [];
    expect(persistedKeys).toEqual(
      expect.arrayContaining([
        JSON.stringify(queryKeys.lists()),
        JSON.stringify(queryKeys.listItems(11)),
        JSON.stringify(queryKeys.listItems(22)),
      ]),
    );
    expect(persistedKeys).not.toContain(JSON.stringify(['listItems', '1']));

    await page.reload();

    await expect(page).toHaveURL(/slug=1/);
    await expect(page.getByRole('heading', { name: 'The Wire' })).toBeVisible();
    expect(listRequests).toBe(0);
  });

  test('loads list items in pages of 20 and appends the next page on scroll', async ({ page }) => {
    const shows: Show[] = Array.from({ length: 25 }, (_, index) => {
      const label = String(index + 1).padStart(2, '0');
      return makeShow({
        trakt: 1000 + index + 1,
        slug: `list-show-${label}`,
        title: `List Show ${label}`,
        year: 2024,
        tmdb: 2000 + index + 1,
        tvdb: 3000 + index + 1,
      });
    });
    const requestedTmdbIds: number[] = [];

    await seedApp(page, {
      lists: [
        {
          ...makeList(shows[0]),
          name: 'Big List',
          ids: { slug: 'big-list', trakt: 11 },
        },
      ],
      listItems: {
        '11': shows.map((show, index) => makeListItem(show, index + 1)),
      },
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

    await page.goto('/lists?slug=big-list');

    await expect(page.getByRole('heading', { name: 'List Show 01', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'List Show 20', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'List Show 21', exact: true })).toHaveCount(0);
    await expect.poll(() => requestedTmdbIds.length).toBe(20);
    expect(requestedTmdbIds.every((id) => id <= 2020)).toBe(true);

    const sentinel = page.locator('t-infinite-scroll .page-sentinel');
    await expect(sentinel).toHaveCount(1);
    await sentinel.scrollIntoViewIfNeeded();

    await expect(page.getByRole('heading', { name: 'List Show 21', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'List Show 25', exact: true })).toBeVisible();
    await expect(sentinel).toHaveCount(0);
    await expect.poll(() => requestedTmdbIds.length).toBe(25);
  });
});
