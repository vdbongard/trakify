import { expect, test, type Locator, type Page } from '@playwright/test';
import { queryKeys } from '../src/app/shared/query-keys';
import {
  blockExternalTraffic,
  createResponseGate,
  mockEpisodeHistoryActions,
  mockShowPageApi,
  mockTmdb,
  mockTmdbImageSize,
  mockTrakt,
  pathEquals,
  traktBaseUrl,
} from './helpers/api';
import { readPersistedQueryCache, seedApp } from './helpers/seed';
import {
  probeArtworkTransition,
  readArtworkTransitionProbe,
  recordedNames,
  recordTransitionNames,
  resetArtworkTransitionProbe,
  STILL_TRANSITION_NAME as STILL_NAME,
  waitForViewTransition,
  type VisualRect,
} from './helpers/transitions';
import {
  breakingBad,
  defaultConfig,
  gameOfThrones,
  makeEpisode,
  makeEpisodeFull,
  makeHistoryPlay,
  makeLastActivity,
  makeTmdbEpisode,
  makeTmdbShow,
  makeWatchedShowsSeed,
} from './helpers/fixtures';

const IMAGE_DIAGNOSTICS = ['NG02952', 'NG02955'];

function textBox(locator: Locator): Promise<{ left: number; right: number }> {
  return locator.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const { left, right } = range.getBoundingClientRect();
    return { left, right };
  });
}

function watchedAt(hours: number, minutes: number, daysAgo = 0): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

async function mockGatedGermanEpisode(page: Page): Promise<{
  translationGate: ReturnType<typeof createResponseGate>;
  stillGate: ReturnType<typeof createResponseGate>;
}> {
  const translationGate = createResponseGate();
  const stillGate = createResponseGate();

  await mockTmdbImageSize(page, 'w300', 300, 169);
  await mockTmdb(page, pathEquals('/3/tv/1399'), makeTmdbShow(breakingBad));
  await page.route(
    `${traktBaseUrl}/shows/1/seasons/2/episodes/5/translations/de`,
    async (route) => {
      await translationGate.wait;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ title: 'Bruch (DE)' }]),
      });
    },
  );
  await mockTmdb(
    page,
    pathEquals('/3/tv/1399/season/2/episode/5'),
    makeTmdbEpisode(breakingBad, 2, 5, 'Breakage', '/still.jpg'),
    { gate: stillGate.wait },
  );

  return { translationGate, stillGate };
}

async function expectReadyGermanRow(page: Page): Promise<void> {
  const row = page.getByRole('link', { name: /S02E05/ });
  await expect(row).toContainText('Breaking Bad (DE)');
  await expect(row).toContainText('Bruch (DE)');
  await expect(page.getByRole('img', { name: 'Bruch (DE)' })).toHaveAttribute(
    'src',
    /\/t\/p\/w300\/still\.jpg$/,
  );
  await expect(page.locator('t-spinner')).toHaveCount(0);
}

async function mockFollowedRewatch(page: Page, stillOnItsWay?: Promise<void>): Promise<void> {
  const episode = makeEpisodeFull(breakingBad, { season: 1, number: 1, title: 'Pilot' });
  const plays = [
    makeHistoryPlay(breakingBad, {
      id: 100,
      season: 1,
      number: 1,
      title: 'Pilot',
      watchedAt: watchedAt(9, 0),
    }),
    makeHistoryPlay(breakingBad, {
      id: 99,
      season: 1,
      number: 1,
      title: 'Pilot',
      watchedAt: watchedAt(20, 0, 1),
    }),
  ];

  await seedApp(page);
  await mockTmdbImageSize(page, 'w300', 300, 169);
  await mockTmdbImageSize(page, 'w500', 500, 281, stillOnItsWay);
  await mockTmdbImageSize(page, 'w780', 780, 439, stillOnItsWay);
  await mockTmdbImageSize(page, 'w1280', 1280, 720, stillOnItsWay);
  await mockTmdbImageSize(page, 'original', 1920, 1080, stillOnItsWay);
  await mockTrakt(page, pathEquals('/users/me/history/episodes'), plays);
  await mockShowPageApi(page, breakingBad);
  await mockTrakt(page, pathEquals('/shows/1/seasons/1'), [episode]);
  await mockTmdb(page, pathEquals('/3/tv/1399/season/1/episode/1'), {
    ...makeTmdbEpisode(breakingBad, 1, 1, 'Pilot'),
    still_path: '/still.jpg',
  });
  await mockEpisodeHistoryActions(page);
}

const todayPlay = makeHistoryPlay(breakingBad, {
  id: 100,
  season: 2,
  number: 5,
  title: 'Breakage',
  watchedAt: watchedAt(9, 0),
});
const yesterdayPlay = makeHistoryPlay(gameOfThrones, {
  id: 101,
  season: 1,
  number: 1,
  title: 'Winter Is Coming',
  watchedAt: watchedAt(20, 0, 1),
});

test.describe('History', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
  });

  test('lists recent Plays grouped by day', async ({ page }) => {
    const imageWarnings: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        imageWarnings.push(message.text());
      }
    });

    await seedApp(page);
    await mockTmdbImageSize(page, 'w300', 300, 169);
    await mockTrakt(page, pathEquals('/users/me/history/episodes'), [todayPlay, yesterdayPlay]);
    await mockTmdb(page, pathEquals('/3/tv/1399'), {
      ...makeTmdbShow(breakingBad),
      poster_path: '/poster.jpg',
    });
    await mockTmdb(page, pathEquals('/3/tv/1399/season/2/episode/5'), {
      ...makeTmdbEpisode(breakingBad, 2, 5, 'Breakage'),
      still_path: '/still.jpg',
    });
    await mockTmdb(page, pathEquals('/3/tv/1390'), {
      ...makeTmdbShow(gameOfThrones),
      poster_path: '/poster.jpg',
    });
    await mockTmdb(page, pathEquals('/3/tv/1390/season/1/episode/1'), {
      ...makeTmdbEpisode(gameOfThrones, 1, 1, 'Winter Is Coming'),
      still_path: null,
    });

    await page.goto('/shows/history');

    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Yesterday' })).toBeVisible();

    const episode = page.getByRole('link', { name: /S02E05/ });
    await expect(episode).toBeVisible();
    await expect(episode).toHaveAttribute('href', '/shows/s/breaking-bad/season/2/episode/5');
    await expect(episode).toContainText('Breaking Bad');
    await expect(episode).toContainText('Breakage');
    await expect(episode).toContainText('09:00');

    await expect(page.getByRole('link', { name: /S01E01/ })).toContainText('Winter Is Coming');

    const [labelBox, timeBox, rowBox] = await Promise.all([
      textBox(episode.getByText('S02E05 Breakage')),
      textBox(episode.getByText('09:00')),
      episode.boundingBox(),
    ]);
    expect(timeBox.left).toBeCloseTo(labelBox.left, 0);
    expect(rowBox!.x + rowBox!.width - timeBox.right).toBeGreaterThan(100);

    await expect(page.getByRole('img', { name: 'Breakage' })).toHaveAttribute(
      'src',
      /\/t\/p\/w300\/still\.jpg$/,
    );
    await expect(page.getByRole('link', { name: /S01E01/ }).getByRole('img')).toHaveAttribute(
      'src',
      '/still.png',
    );

    await expect(episode.getByText('09:00')).toHaveCSS('cursor', 'default');
    await expect(page.getByRole('img', { name: 'Breakage' })).toHaveCSS('cursor', 'pointer');

    await expect
      .poll(() =>
        page
          .getByRole('img', { name: 'Breakage' })
          .evaluate((img) => (img as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    expect(
      imageWarnings.filter((text) => IMAGE_DIAGNOSTICS.some((code) => text.includes(code))),
    ).toEqual([]);
  });

  test('refreshes a cached Episode missing still_path on reload and swaps in the new still', async ({
    page,
  }) => {
    let episodeRequests = 0;

    await seedApp(page);
    await mockTmdbImageSize(page, 'w300', 300, 169);
    await mockTrakt(page, pathEquals('/users/me/history/episodes'), [todayPlay]);
    await mockTmdb(page, pathEquals('/3/tv/1399'), {
      ...makeTmdbShow(breakingBad),
      poster_path: '/poster.jpg',
    });
    await page.route('https://api.themoviedb.org/3/tv/1399/season/2/episode/5**', async (route) => {
      episodeRequests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...makeTmdbEpisode(breakingBad, 2, 5, 'Breakage'),
          still_path: episodeRequests === 1 ? null : '/newly-added-still.jpg',
        }),
      });
    });

    await page.goto('/shows/history');
    const rowImage = page.getByRole('img', { name: 'Breakage' });
    await expect(rowImage).toHaveAttribute('src', '/still.png');

    await page.reload();
    await expect(rowImage).toHaveAttribute('src', /\/t\/p\/w300\/newly-added-still\.jpg$/, {
      timeout: 10_000,
    });
    expect(episodeRequests).toBe(2);
  });

  test("shows the Show and Episode titles in the viewer's language", async ({ page }) => {
    await seedApp(page, { config: { ...defaultConfig(), language: 'de-DE' } });
    await mockTrakt(page, pathEquals('/users/me/history/episodes'), [todayPlay]);
    await mockTrakt(page, pathEquals('/shows/1/translations/de'), [{ title: 'Breaking Bad (DE)' }]);
    await mockTrakt(page, pathEquals('/shows/1/seasons/2/episodes/5/translations/de'), [
      { title: 'Bruch (DE)' },
    ]);

    await page.goto('/shows/history');

    const row = page.getByRole('link', { name: /S02E05/ });
    await expect(row).toContainText('Breaking Bad (DE)');
    await expect(row).toContainText('Bruch (DE)');
  });

  test('withholds entries until the German translation and Episode still are ready', async ({
    page,
  }) => {
    await seedApp(page, { config: { ...defaultConfig(), language: 'de-DE' } });
    await mockTrakt(page, pathEquals('/users/me/history/episodes'), [todayPlay]);
    await mockTrakt(page, pathEquals('/shows/1/translations/de'), [{ title: 'Breaking Bad (DE)' }]);
    const { translationGate, stillGate } = await mockGatedGermanEpisode(page);

    await page.goto('/shows/history');

    await expect(page.locator('t-spinner')).toBeVisible();
    await expect(page.locator('t-history-item')).toHaveCount(0);

    translationGate.release();
    await expect(page.locator('t-spinner')).toBeVisible();
    await expect(page.locator('t-history-item')).toHaveCount(0);

    stillGate.release();
    await expectReadyGermanRow(page);
  });

  test('withholds cached Plays behind a spinner until evicted German translations and stills arrive', async ({
    page,
  }) => {
    await seedApp(page, {
      config: { ...defaultConfig(), language: 'de-DE' },
      queryCache: [
        {
          queryKey: queryKeys.history(),
          data: { pages: [[todayPlay]], pageParams: [1] },
        },
        {
          queryKey: queryKeys.showTranslation(breakingBad.ids.trakt, 'de-DE'),
          data: { title: 'Breaking Bad (DE)' },
        },
        {
          queryKey: queryKeys.tmdbShow(breakingBad.ids.tmdb, 'de-DE'),
          data: { ...makeTmdbShow(breakingBad), name: 'Breaking Bad (DE)' },
        },
      ],
    });
    const { translationGate, stillGate } = await mockGatedGermanEpisode(page);

    await page.goto('/shows/history');

    await expect(page.locator('t-spinner')).toBeVisible();
    await expect(page.locator('t-history-item')).toHaveCount(0);
    await expect(page.getByText('Breakage')).toHaveCount(0);

    translationGate.release();
    stillGate.release();

    await expectReadyGermanRow(page);
  });

  test('shows the empty state for an account with no Plays', async ({ page }) => {
    await seedApp(page);
    await mockTrakt(page, pathEquals('/users/me/history/episodes'), []);

    await page.goto('/shows/history');

    await expect(page.getByText('No episodes watched yet.')).toBeVisible();
  });

  test('is reachable from the bottom tabs', async ({ page }) => {
    await seedApp(page);
    await mockTrakt(page, pathEquals('/users/me/history/episodes'), []);

    await page.goto('/shows/watchlist');

    await page.getByRole('tab', { name: 'History' }).click();

    await expect(page).toHaveURL('/shows/history');
  });

  test('morphs the followed Play into the still on the Episode page', async ({ page }) => {
    const messages: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        messages.push(message.text());
      }
    });

    await recordTransitionNames(page);
    await mockFollowedRewatch(page);

    await page.goto('/shows/history');

    await expect(page.getByRole('img', { name: 'Pilot' }).first()).toBeVisible();

    await page
      .getByRole('link', { name: /S01E01/ })
      .first()
      .click();

    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/1');
    await expect(page.locator('t-episode-still .still-wrapper')).toHaveCSS(
      'view-transition-name',
      STILL_NAME,
    );

    expect((await recordedNames(page)).old).toEqual([[STILL_NAME]]);
    expect(messages.filter((text) => /duplicate view-transition-name/i.test(text))).toEqual([]);
  });

  test('morphs the still back into the Play it was followed from', async ({ page }) => {
    const messages: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        messages.push(message.text());
      }
    });

    await recordTransitionNames(page);
    await mockFollowedRewatch(page);

    await page.goto('/shows/history');
    await expect(page.getByRole('img', { name: 'Pilot' }).first()).toBeVisible();

    await page
      .getByRole('link', { name: /S01E01/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/1');

    await page.goBack();

    await expect(page).toHaveURL('/shows/history');
    const thumbnails = page.locator('t-history-item img.artwork-image');
    await expect(thumbnails.first()).toHaveCSS('view-transition-name', STILL_NAME);
    await expect(thumbnails.nth(1)).toHaveCSS('view-transition-name', 'none');

    expect((await recordedNames(page)).new).toEqual([[STILL_NAME], [STILL_NAME]]);
    expect(messages.filter((text) => /duplicate view-transition-name/i.test(text))).toEqual([]);
  });

  test('takes the still name off the Play again once the morph back has run', async ({ page }) => {
    await mockFollowedRewatch(page);

    await page.goto('/shows/history');
    await expect(page.getByRole('img', { name: 'Pilot' }).first()).toBeVisible();

    await page
      .getByRole('link', { name: /S01E01/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/1');

    await page.goBack();

    const thumbnail = page.locator('t-history-item img.artwork-image').first();
    await expect(thumbnail).toHaveCSS('view-transition-name', STILL_NAME);
    await expect(thumbnail).not.toHaveCSS('view-transition-name', STILL_NAME);
  });

  test('keeps the Play’s artwork on the Episode page until its own still has loaded', async ({
    page,
  }) => {
    let releaseStill = (): void => undefined;
    const stillOnItsWay = new Promise<void>((resolve) => {
      releaseStill = resolve;
    });

    await mockFollowedRewatch(page, stillOnItsWay);

    await page.goto('/shows/history');
    const rowArtwork = page.locator('t-history-item img.artwork-image').first();
    await expect(rowArtwork).toBeVisible();
    const rowArtworkUrl = await rowArtwork.getAttribute('src');

    await page
      .getByRole('link', { name: /S01E01/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/1');

    const ownStill = page.locator('t-episode-still img[alt="Episode still"]');
    const standIn = page.locator('t-episode-still img.artwork-stand-in');

    await expect(standIn).toHaveJSProperty('src', rowArtworkUrl);
    await expect(standIn).toHaveJSProperty('complete', true);
    expect(await standIn.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(300);
    await expect(standIn).toHaveCSS('opacity', '1');
    await expect(standIn).toHaveCSS('z-index', '0');
    await expect(ownStill).toHaveCSS('z-index', '1');
    await expect(ownStill).toHaveJSProperty('complete', false);

    const standInBox = await standIn.boundingBox();
    const ownStillBox = await ownStill.boundingBox();
    expect(standInBox?.width).toBeCloseTo(ownStillBox?.width ?? 0, 0);
    expect(standInBox?.height).toBeCloseTo(ownStillBox?.height ?? 0, 0);

    releaseStill();
    await expect(ownStill).toHaveJSProperty('complete', true);
  });

  test('morphs the still back after the Episode page was reloaded', async ({ page }) => {
    await recordTransitionNames(page);
    await mockFollowedRewatch(page);

    await page.goto('/shows/history');
    await expect(page.getByRole('img', { name: 'Pilot' }).first()).toBeVisible();

    await page
      .getByRole('link', { name: /S01E01/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/1');

    await page.reload();
    await expect(page.locator('t-episode-still .still-wrapper')).toHaveCSS(
      'view-transition-name',
      STILL_NAME,
    );

    await page.goBack();

    await expect(page).toHaveURL('/shows/history');
    await expect(page.locator('t-history-item img.artwork-image').first()).toHaveCSS(
      'view-transition-name',
      STILL_NAME,
    );
    expect((await recordedNames(page)).new.at(-1)).toEqual([STILL_NAME]);
  });

  test('compositor-accelerates the episode-still morph between History and Episode', async ({
    page,
  }) => {
    const measureRect = (locator: Locator): Promise<VisualRect> =>
      locator.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      });
    const expectRectCloseTo = (actual: VisualRect, expected: VisualRect): void => {
      expect(actual.left).toBeCloseTo(expected.left, 0);
      expect(actual.top).toBeCloseTo(expected.top, 0);
      expect(actual.width).toBeCloseTo(expected.width, 0);
      expect(actual.height).toBeCloseTo(expected.height, 0);
    };

    await mockFollowedRewatch(page);
    await probeArtworkTransition(page, `::view-transition-group(${STILL_NAME})`);

    await page.goto('/shows/history');
    const thumbnail = page.locator('t-history-item img.artwork-image').first();
    await expect(thumbnail).toBeVisible();
    await waitForViewTransition(page);

    const historyThumbRect = await measureRect(thumbnail);
    await resetArtworkTransitionProbe(page);

    const cdp = await page.context().newCDPSession(page);
    const traceEvents: { name?: string; args?: { data?: Record<string, unknown> } }[] = [];
    cdp.on('Tracing.dataCollected', (event) => {
      traceEvents.push(...(event.value as typeof traceEvents));
    });
    const traceComplete = new Promise<void>((resolve) =>
      cdp.once('Tracing.tracingComplete', () => resolve()),
    );
    await cdp.send('Tracing.start', { categories: 'blink.animations' });

    await page
      .getByRole('link', { name: /S01E01/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/1');
    const heroStill = page.locator('t-episode-still .still-wrapper');
    await expect(heroStill).toBeVisible();
    await waitForViewTransition(page);

    await cdp.send('Tracing.end');
    await traceComplete;
    await cdp.detach();

    const episodeStillRect = await measureRect(heroStill);
    const outboundProbe = await readArtworkTransitionProbe(page);
    expect(outboundProbe.groupAnimationProperties).toEqual([['transform']]);
    expect(outboundProbe.groupSnapshots).toHaveLength(1);
    expect(outboundProbe.groupSnapshots[0].easing).toBe('ease');
    expectRectCloseTo(outboundProbe.groupSnapshots[0].from, historyThumbRect);
    expectRectCloseTo(outboundProbe.groupSnapshots[0].to, episodeStillRect);

    const widthHeightFailures = traceEvents.filter(
      (event) =>
        event.name === 'Animation' &&
        Array.isArray(event.args?.data?.['unsupportedProperties']) &&
        (event.args?.data?.['unsupportedProperties'] as string[]).includes('width'),
    );
    expect(widthHeightFailures).toEqual([]);

    await page.goBack();
    await expect(page).toHaveURL('/shows/history');
    await expect(thumbnail).toBeVisible();
    await waitForViewTransition(page);

    const returnProbe = await readArtworkTransitionProbe(page);
    expect(returnProbe.groupAnimationProperties).toEqual([['transform'], ['transform']]);
    expect(returnProbe.groupSnapshots).toHaveLength(2);
    expect(returnProbe.groupSnapshots[1].easing).toBe('ease');
    expectRectCloseTo(returnProbe.groupSnapshots[1].from, episodeStillRect);
    expectRectCloseTo(returnProbe.groupSnapshots[1].to, historyThumbRect);
  });

  test('prefetches History page 1 when hovering the History tab', async ({ page }) => {
    await seedApp(page, { showsWatched: [] });
    await mockTmdbImageSize(page, 'w300', 300, 169);
    let historyRequests = 0;
    await page.route(
      (url) => url.pathname === '/users/me/history/episodes',
      async (route) => {
        historyRequests += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([todayPlay]),
        });
      },
    );
    await mockTmdb(page, pathEquals('/3/tv/1399'), makeTmdbShow(breakingBad));
    await mockTmdb(
      page,
      pathEquals('/3/tv/1399/season/2/episode/5'),
      makeTmdbEpisode(breakingBad, 2, 5, 'Breakage', '/still.jpg'),
    );

    await page.goto('/shows/progress');
    const historyTab = page.getByRole('tab', { name: 'History' });
    await historyTab.hover();

    await expect.poll(() => historyRequests).toBe(1);
    await expect
      .poll(async () => {
        const persisted = await readPersistedQueryCache(page);
        return persisted?.clientState.queries.map((query) => JSON.stringify(query.queryKey)) ?? [];
      })
      .toContain(JSON.stringify(queryKeys.history()));

    await page.evaluate(() => {
      const target = window as unknown as { historySpinnerSeen?: boolean };
      target.historySpinnerSeen = false;
      const observer = new MutationObserver(() => {
        if (document.querySelector('t-history t-spinner')) {
          target.historySpinnerSeen = true;
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });

    await historyTab.click();
    await expect(page).toHaveURL('/shows/history');
    await expect(page.getByRole('link', { name: /S02E05/ })).toContainText('Breakage');
    await expect(page.locator('t-spinner')).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as unknown as { historySpinnerSeen?: boolean }).historySpinnerSeen,
      ),
    ).toBe(false);
    expect(historyRequests).toBe(1);
  });

  test('keeps cached German History translations across Sync so History opens without re-fetching them', async ({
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
    const oldActivity = '2026-01-01T00:00:00.000Z';

    await seedApp(page, {
      config: {
        ...defaultConfig(),
        language: 'de-DE',
        lastFetchedAt: { sync: '2020-01-01T00:00:00.000Z' },
      },
      lastActivity: makeLastActivity(oldActivity),
      showsWatched: watchedSeed.showsWatched,
      showsProgress: watchedSeed.showsProgress,
      showsProgressOverview: watchedSeed.showsProgressOverview,
      showsEpisodes: watchedSeed.showsEpisodes,
      tmdbShows: watchedSeed.tmdbShows,
      queryCache: [
        {
          queryKey: queryKeys.history(),
          data: { pages: [[todayPlay]], pageParams: [1] },
        },
        {
          queryKey: queryKeys.showTranslation(breakingBad.ids.trakt, 'de-DE'),
          data: { title: 'Breaking Bad (DE)' },
        },
        {
          queryKey: queryKeys.episodeTranslation(breakingBad.ids.trakt, 2, 5, 'de-DE'),
          data: { title: 'Bruch (DE)' },
        },
        {
          queryKey: queryKeys.tmdbEpisode(breakingBad.ids.tmdb, 2, 5),
          data: makeTmdbEpisode(breakingBad, 2, 5, 'Breakage', '/still.jpg'),
        },
      ],
    });

    await mockTmdbImageSize(page, 'w300', 300, 169);
    await mockTrakt(page, pathEquals('/sync/last_activities'), makeLastActivity(oldActivity));
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2/translations/de`),
      [{ title: 'Die Katze ist im Sack' }],
    );
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), makeTmdbShow(breakingBad));

    let historyEpisodeTranslationRequests = 0;
    await page.route(
      `${traktBaseUrl}/shows/${breakingBad.ids.trakt}/seasons/2/episodes/5/translations/de`,
      async (route) => {
        historyEpisodeTranslationRequests += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ title: 'Bruch (DE)' }]),
        });
      },
    );

    await page.goto('/shows/progress');

    await expect
      .poll(async () => {
        const persisted = await readPersistedQueryCache(page);
        return persisted?.clientState.queries.map((query) => JSON.stringify(query.queryKey)) ?? [];
      })
      .toContain(
        JSON.stringify(queryKeys.episodeTranslation(breakingBad.ids.trakt, 1, 2, 'de-DE')),
      );

    await page.getByRole('tab', { name: 'History' }).click();

    await expect(page).toHaveURL('/shows/history');
    await expectReadyGermanRow(page);
    expect(historyEpisodeTranslationRequests).toBe(0);
  });
});
