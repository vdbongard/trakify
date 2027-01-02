import { expect, test, type Page } from '@playwright/test';
import { queryKeys } from '../src/app/core/query/query-keys';
import {
  blockExternalTraffic,
  mockTmdb,
  mockTmdbImageSize,
  mockTmdbPosterSizes,
  mockTrakt,
  pathEquals,
  traktBaseUrl,
} from './helpers/api';
import {
  breakingBad,
  defaultConfig,
  makeEpisode,
  makeHistoryPlay,
  makeTmdbEpisode,
  makeTmdbShow,
  makeWatchedShowsSeed,
} from './helpers/fixtures';
import { readPersistedQueryCache, seedApp } from './helpers/seed';

async function readPersistedQueryKeys(page: Page): Promise<string[]> {
  const persisted = await readPersistedQueryCache(page);
  return persisted?.clientState.queries.map((query) => JSON.stringify(query.queryKey)) ?? [];
}

test.describe('Translation IndexedDB cache, warm-up, and language switching', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await mockTmdbPosterSizes(page);
    await mockTmdbImageSize(page, 'w300', 300, 169);
  });

  test('warms non-English Show and Episode translations into IndexedDB without localStorage writes and reuses them across reloads', async ({
    page,
  }) => {
    const todayPlay = makeHistoryPlay(breakingBad, {
      id: 200,
      season: 2,
      number: 5,
      title: 'Breakage',
      watchedAt: new Date().toISOString(),
    });

    await seedApp(page, { config: { ...defaultConfig(), language: 'de-DE' } });
    await mockTrakt(page, pathEquals('/users/me/history/episodes'), [todayPlay]);
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/2/episode/5`),
      makeTmdbEpisode(breakingBad, 2, 5, 'Breakage', '/still.jpg'),
    );

    let showTranslationRequests = 0;
    let episodeTranslationRequests = 0;
    await page.route(`${traktBaseUrl}/shows/${breakingBad.ids.trakt}/translations/de`, (route) => {
      showTranslationRequests += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ title: 'Breaking Bad (DE)' }]),
      });
    });
    await page.route(
      `${traktBaseUrl}/shows/${breakingBad.ids.trakt}/seasons/2/episodes/5/translations/de`,
      (route) => {
        episodeTranslationRequests += 1;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ title: 'Bruch (DE)' }]),
        });
      },
    );

    await page.goto('/shows/history');

    const row = page.getByRole('link', { name: /S02E05/ });
    await expect(row).toContainText('Breaking Bad (DE)');
    await expect(row).toContainText('Bruch (DE)');
    expect(showTranslationRequests).toBe(1);
    expect(episodeTranslationRequests).toBe(1);

    await expect
      .poll(() => readPersistedQueryKeys(page))
      .toEqual(
        expect.arrayContaining([
          JSON.stringify(queryKeys.showTranslation(breakingBad.ids.trakt, 'de-DE')),
          JSON.stringify(queryKeys.episodeTranslation(breakingBad.ids.trakt, 2, 5, 'de-DE')),
        ]),
      );

    const legacyTranslationKeys = await page.evaluate(
      (keys) => keys.map((key) => localStorage.getItem(key)),
      ['showsTranslations', 'showsEpisodesTranslations'],
    );
    expect(legacyTranslationKeys).toEqual([null, null]);

    await page.reload();

    await expect(row).toContainText('Breaking Bad (DE)');
    await expect(row).toContainText('Bruch (DE)');
    expect(showTranslationRequests).toBe(1);
    expect(episodeTranslationRequests).toBe(1);
  });

  test('switches languages live on Progress and evicts translation entries when switching back to en-US', async ({
    page,
  }) => {
    const nextEpisode = makeEpisode(breakingBad, {
      season: 1,
      number: 2,
      title: 'Cat in the Bag',
    });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 2, next: nextEpisode },
    ]);

    await seedApp(page, {
      config: { ...defaultConfig(), language: 'en-US' },
      lastActivity: { all: new Date().toISOString() },
      showsWatched: watchedSeed.showsWatched,
      showsProgress: watchedSeed.showsProgress,
      showsProgressOverview: watchedSeed.showsProgressOverview,
      showsEpisodes: watchedSeed.showsEpisodes,
      tmdbShows: watchedSeed.tmdbShows,
    });

    await mockTrakt(page, pathEquals('/sync/progress/watched'), (url) =>
      url.searchParams.get('page') === '1'
        ? [
            {
              show: breakingBad,
              progress: watchedSeed.showsProgress[String(breakingBad.ids.trakt)],
            },
          ]
        : [],
    );
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/translations/de`), [
      { title: 'Breaking Bad (DE)' },
    ]);
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2/translations/de`),
      [{ title: 'Die Katze ist im Sack' }],
    );
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));

    await page.goto('/shows/progress');

    const item = page.locator('t-show-list-item').first();
    await expect(item).toContainText('Breaking Bad');
    await expect(item).toContainText('Cat in the Bag');

    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole('combobox', { name: 'Language' }).click();
    await page.getByRole('option', { name: 'Deutsch' }).click();

    await expect
      .poll(() => readPersistedQueryKeys(page))
      .toEqual(
        expect.arrayContaining([
          JSON.stringify(queryKeys.showTranslation(breakingBad.ids.trakt, 'de-DE')),
          JSON.stringify(queryKeys.episodeTranslation(breakingBad.ids.trakt, 1, 2, 'de-DE')),
        ]),
      );

    await page.getByRole('link', { name: 'Shows' }).click();
    await expect(page).toHaveURL(/\/shows\/progress$/);
    await expect(item).toContainText('Breaking Bad (DE)');
    await expect(item).toContainText('Die Katze ist im Sack');

    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole('combobox', { name: 'Language' }).click();
    await page.getByRole('option', { name: 'English' }).click();

    await expect
      .poll(async () => {
        const keys = await readPersistedQueryKeys(page);
        return keys.filter(
          (key) => key.startsWith('["showTranslation"') || key.startsWith('["episodeTranslation"'),
        );
      })
      .toEqual([]);

    await page.getByRole('link', { name: 'Shows' }).click();
    await expect(page).toHaveURL(/\/shows\/progress$/);
    await expect(item).toContainText('Breaking Bad');
    await expect(item).not.toContainText('Breaking Bad (DE)');
    await expect(item).toContainText('Cat in the Bag');
    await expect(item).not.toContainText('Die Katze ist im Sack');
  });

  test('never applies stale non-English Episode translations when viewer language is en-US and evicts them on restore', async ({
    page,
  }) => {
    const nextEpisode = makeEpisode(breakingBad, {
      season: 1,
      number: 2,
      title: 'Cat in the Bag',
    });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 2, next: nextEpisode },
    ]);

    await seedApp(page, {
      config: { ...defaultConfig(), language: 'en-US' },
      showsWatched: watchedSeed.showsWatched,
      showsProgress: watchedSeed.showsProgress,
      showsProgressOverview: watchedSeed.showsProgressOverview,
      showsEpisodes: watchedSeed.showsEpisodes,
      tmdbShows: watchedSeed.tmdbShows,
      queryCache: [
        {
          queryKey: queryKeys.showTranslation(breakingBad.ids.trakt, 'de-DE'),
          data: { title: 'Breaking Bad (DE)' },
        },
        {
          queryKey: queryKeys.episodeTranslation(breakingBad.ids.trakt, 1, 2, 'de-DE'),
          data: { title: 'Die Katze ist im Sack' },
        },
      ],
    });
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));

    await page.goto('/shows/progress');

    const item = page.locator('t-show-list-item').first();
    await expect(item).toContainText('Breaking Bad');
    await expect(item).not.toContainText('Breaking Bad (DE)');
    await expect(item).toContainText('Cat in the Bag');
    await expect(item).not.toContainText('Die Katze ist im Sack');

    await expect
      .poll(async () => {
        const keys = await readPersistedQueryKeys(page);
        return keys.filter(
          (key) => key.startsWith('["showTranslation"') || key.startsWith('["episodeTranslation"'),
        );
      })
      .toEqual([]);
  });

  test('renders seeded non-English translations from IndexedDB without issuing translation requests', async ({
    page,
  }) => {
    const nextEpisode = makeEpisode(breakingBad, {
      season: 1,
      number: 2,
      title: 'Cat in the Bag',
    });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 2, next: nextEpisode },
    ]);

    let translationRequests = 0;
    await page.route(`${traktBaseUrl}/**/translations/**`, (route) => {
      translationRequests += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await seedApp(page, {
      config: { ...defaultConfig(), language: 'de-DE' },
      showsWatched: watchedSeed.showsWatched,
      showsProgress: watchedSeed.showsProgress,
      showsProgressOverview: watchedSeed.showsProgressOverview,
      showsEpisodes: watchedSeed.showsEpisodes,
      tmdbShows: watchedSeed.tmdbShows,
      showsTranslations: {
        [String(breakingBad.ids.trakt)]: { title: 'Breaking Bad (DE)' },
      },
      showsEpisodesTranslations: {
        [`${breakingBad.ids.trakt}-1-2`]: { title: 'Die Katze ist im Sack' },
      },
    });
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));

    await page.goto('/shows/progress');

    const item = page.locator('t-show-list-item').first();
    await expect(item).toContainText('Breaking Bad (DE)');
    await expect(item).toContainText('Die Katze ist im Sack');
    expect(translationRequests).toBe(0);
  });
});
