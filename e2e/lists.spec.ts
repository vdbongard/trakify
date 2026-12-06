import { expect, test } from '@playwright/test';
import { LocalStorage } from '../src/types/Enum';
import { queryKeys } from '../src/app/shared/query-keys';
import { blockExternalTraffic, mockTrakt, pathEquals, traktBaseUrl } from './helpers/api';
import { readPersistedQueryCache, seedApp } from './helpers/seed';
import {
  breakingBad,
  makeList,
  makeListItem,
  makeShowWatched,
  makeTmdbShow,
  theWire,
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
      [LocalStorage.LISTS, LocalStorage.LIST_ITEMS],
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
});
