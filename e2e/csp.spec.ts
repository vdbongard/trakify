import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  blockExternalTraffic,
  mockShowPageApi,
  mockTmdb,
  mockTmdbImageSize,
  mockTmdbPosterSizes,
  mockTmdbShow,
  mockTrakt,
  pathEquals,
} from './helpers/api';
import { seedApp } from './helpers/seed';
import {
  breakingBad,
  makeEpisodeFull,
  makeHistoryPlay,
  makeLastActivity,
  makeList,
  makeListItem,
  makeShowProgress,
  makeTmdbEpisode,
  makeTmdbSeason,
  makeTmdbShow,
  makeWatchedShowsSeed,
  type Stats,
} from './helpers/fixtures';

interface RecordedCspViolation {
  blockedURI: string;
  violatedDirective: string;
  effectiveDirective: string;
  disposition: string;
}

declare global {
  interface Window {
    cspViolations?: RecordedCspViolation[];
  }
}

const LAST_ACTIVITY_TIMESTAMP = '2026-01-10T20:00:00.000Z';
const YOUTUBE_EMBED_URL = 'https://www.youtube.com/embed/**';
const MOCK_FONT_URL = 'https://fonts.gstatic.com/s/roboto/v51/mock-roboto.woff2';

const statsFixture: Stats = {
  movies: { plays: 0, watched: 0, minutes: 0, collected: 0, ratings: 0, comments: 0 },
  shows: { watched: 1, collected: 0, ratings: 0, comments: 0 },
  seasons: { ratings: 0, comments: 0 },
  episodes: { plays: 1, watched: 1, minutes: 58, collected: 0, ratings: 0, comments: 0 },
  network: { friends: 0, followers: 0, following: 0 },
  ratings: {
    total: 0,
    distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0 },
  },
};

const trailerVideo = {
  id: 'trailer-1',
  iso_639_1: 'en',
  iso_3166_1: 'US',
  key: 'HhesaQXLuRY',
  name: 'Official Trailer',
  official: true,
  published_at: '2008-01-01T00:00:00.000Z',
  site: 'YouTube',
  size: 1080,
  type: 'Trailer',
};

async function installCspObserver(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.cspViolations?.push({
        blockedURI: event.blockedURI,
        violatedDirective: event.violatedDirective,
        effectiveDirective: event.effectiveDirective,
        disposition: event.disposition,
      });
    });
  });
}

function trackBrowserErrors(page: Page): {
  consoleErrors: string[];
  pageErrors: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.text().includes('NG029')) {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });

  return { consoleErrors, pageErrors };
}

async function mockGoogleFontsAndArtwork(page: Page): Promise<void> {
  await mockTmdbPosterSizes(page);
  await mockTmdbImageSize(page, 'w300', 300, 169);
  await mockTmdbImageSize(page, 'original', 1000, 1500);
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/css; charset=utf-8',
      body: `@font-face { font-family: 'Roboto'; font-weight: 400; src: url(${MOCK_FONT_URL}) format('woff2'); }`,
    }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'font/woff2', body: Buffer.alloc(0) }),
  );
}

async function readCspViolations(page: Page): Promise<RecordedCspViolation[]> {
  return page.evaluate(() => window.cspViolations ?? []);
}

async function expectCleanRoute(
  page: Page,
  pathname: string,
  readyLocator: Locator,
): Promise<void> {
  await page.goto(pathname);
  await expect(readyLocator).toBeVisible();
  expect(await readCspViolations(page)).toEqual([]);
}

async function setupAuthenticatedCspFixtures(page: Page): Promise<void> {
  const progress = makeShowProgress(breakingBad, { completed: 1, aired: 2 });
  const episode1 = makeEpisodeFull(breakingBad, { season: 1, number: 1, title: 'Pilot' });
  const episode2 = makeEpisodeFull(breakingBad, {
    season: 1,
    number: 2,
    title: "Cat's in the Bag...",
  });
  const tmdbEpisode1 = makeTmdbEpisode(breakingBad, 1, 1, 'Pilot', '/still-1.jpg');
  const tmdbEpisode2 = makeTmdbEpisode(breakingBad, 1, 2, "Cat's in the Bag...", '/still-2.jpg');
  const tmdbSeason1 = makeTmdbSeason(breakingBad.ids.tmdb!, {
    seasonNumber: 1,
    episodes: [tmdbEpisode1, tmdbEpisode2],
  });
  const tmdbShowSummary = makeTmdbShow(breakingBad, { posterPath: '/poster.jpg' });
  const lastActivity = makeLastActivity(LAST_ACTIVITY_TIMESTAMP);
  const keepWatchingList = makeList(breakingBad, {
    id: 11,
    slug: 'keep-watching',
    name: 'Keep watching',
  });
  const keepWatchingItems = [makeListItem(breakingBad, 1)];
  const watchedSeed = makeWatchedShowsSeed([{ show: breakingBad, completed: 1, aired: 2 }]);

  await blockExternalTraffic(page);
  await mockGoogleFontsAndArtwork(page);
  await page.route(YOUTUBE_EMBED_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html><body>Mock YouTube Trailer</body></html>',
    }),
  );

  await seedApp(page, {
    ...watchedSeed,
    lastActivity,
    showsHidden: [],
    watchlist: [],
    lists: [keepWatchingList],
    listItems: { '11': keepWatchingItems },
    showsEpisodes: {
      [`${breakingBad.ids.trakt}-1-1`]: episode1,
      [`${breakingBad.ids.trakt}-1-2`]: episode2,
    },
    tmdbShows: {
      [breakingBad.ids.tmdb!]: tmdbShowSummary,
    },
    tmdbSeasons: {
      [`${breakingBad.ids.tmdb}-1`]: tmdbSeason1,
    },
    tmdbEpisodes: {
      [`${breakingBad.ids.tmdb}-1-1`]: tmdbEpisode1,
      [`${breakingBad.ids.tmdb}-1-2`]: tmdbEpisode2,
    },
  });

  await mockTrakt(
    page,
    pathEquals('/oauth/token'),
    {
      access_token: 'e2e-access-token',
      token_type: 'Bearer',
      expires_in: 7776000,
      refresh_token: 'e2e-refresh-token',
      scope: 'public',
      created_at: Math.floor(Date.now() / 1000),
    },
    { method: 'POST' },
  );
  await mockTrakt(page, pathEquals('/sync/last_activities'), lastActivity);
  await mockTrakt(page, pathEquals('/sync/watched/shows'), watchedSeed.showsWatched);
  await mockTrakt(page, pathEquals('/sync/progress/watched'), []);
  await mockTrakt(page, pathEquals('/users/hidden/progress_watched'), []);
  await mockTrakt(page, pathEquals('/users/me/watchlist/shows'), []);
  await mockTrakt(page, pathEquals('/users/me/lists'), [keepWatchingList]);
  await mockTrakt(page, pathEquals('/users/me/lists/11/items/show'), keepWatchingItems);
  await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/people`), { cast: [] });
  await mockShowPageApi(page, breakingBad, progress);
  await mockTmdbShow(page, breakingBad, tmdbShowSummary, {
    videos: { results: [trailerVideo] },
  });
  await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons`), [
    {
      aired_episodes: 2,
      episode_count: 2,
      first_aired: '2008-01-20T19:00:00.000Z',
      ids: { trakt: 1001, tvdb: null, tmdb: 1001 },
      number: 1,
      overview: 'Season 1 overview',
      title: 'Season 1',
    },
  ]);
  await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1`), [
    episode1,
    episode2,
  ]);
  await mockTrakt(
    page,
    pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/2`),
    episode2,
  );
  await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1`), tmdbSeason1);
  await mockTmdb(
    page,
    pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/1`),
    tmdbEpisode1,
  );
  await mockTmdb(
    page,
    pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/2`),
    tmdbEpisode2,
  );
  await mockTrakt(page, pathEquals('/users/me/history/episodes'), [
    makeHistoryPlay(breakingBad, {
      id: 100,
      season: 1,
      number: 1,
      title: 'Pilot',
      watchedAt: LAST_ACTIVITY_TIMESTAMP,
    }),
  ]);
  await mockTrakt(page, pathEquals('/users/me/stats'), statsFixture);
}

test.describe('Content Security Policy and security headers', () => {
  test('serves CSP and browser security headers on document and asset responses', async ({
    request,
  }) => {
    for (const pathname of ['/', '/shows', '/shows/progress', '/robots.txt']) {
      const response = await request.get(pathname);
      expect(response.status()).toBe(200);

      const headers = response.headers();
      expect(headers['content-security-policy']).toContain("default-src 'self'");
      expect(headers['content-security-policy']).toContain("object-src 'none'");
      expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(headers['x-frame-options']).toBe('DENY');
    }
  });

  test('enforces CSP with zero violations across unauthenticated routes', async ({ page }) => {
    await blockExternalTraffic(page);
    await mockGoogleFontsAndArtwork(page);
    await mockTrakt(page, pathEquals('/shows/watched/weekly'), [
      {
        watcher_count: 1000,
        play_count: 1200,
        collected_count: 0,
        collector_count: 0,
        show: breakingBad,
      },
    ]);
    await mockTmdbShow(page, breakingBad, makeTmdbShow(breakingBad, { posterPath: '/poster.jpg' }));

    await installCspObserver(page);
    const { consoleErrors, pageErrors } = trackBrowserErrors(page);

    await expectCleanRoute(
      page,
      '/shows',
      page.getByRole('heading', { name: 'Breaking Bad' }).first(),
    );
    await expectCleanRoute(
      page,
      '/settings',
      page.getByRole('heading', { name: 'Settings', level: 1 }),
    );
    await expectCleanRoute(page, '/about', page.getByRole('link', { name: /Trakt/i }).first());
    await expectCleanRoute(page, '/login', page.getByRole('button', { name: /login/i }));

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('enforces CSP with zero violations across authenticated routes including Show detail, Trailer dialog, and artwork lightbox', async ({
    page,
  }) => {
    await setupAuthenticatedCspFixtures(page);
    await installCspObserver(page);
    const { consoleErrors, pageErrors } = trackBrowserErrors(page);

    await expectCleanRoute(
      page,
      '/shows/progress',
      page.getByRole('heading', { name: 'Breaking Bad' }),
    );

    await expectCleanRoute(
      page,
      `/shows/s/${breakingBad.ids.slug}`,
      page.getByRole('heading', { name: 'Breaking Bad' }),
    );

    const trailerButton = page.getByRole('button', { name: 'Trailer' });
    await expect(trailerButton).toBeEnabled();
    await trailerButton.click();
    const trailerFrame = page.getByTitle('Trailer');
    await expect(trailerFrame).toBeVisible();
    await expect(trailerFrame).toHaveAttribute(
      'src',
      'https://www.youtube.com/embed/HhesaQXLuRY?autoplay=1',
    );
    await expect(trailerFrame.contentFrame().getByText('Mock YouTube Trailer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trailerFrame).toBeHidden();
    expect(await readCspViolations(page)).toEqual([]);

    const posterLink = page.locator('t-show-header a.image-link');
    await expect(posterLink).toBeVisible();
    await posterLink.click();
    await expect(page.locator('.pswp--open')).toBeVisible();
    await page.goBack();
    await expect(page.locator('.pswp--open')).toHaveCount(0);
    expect(await readCspViolations(page)).toEqual([]);

    await expectCleanRoute(
      page,
      `/shows/s/${breakingBad.ids.slug}/season/1`,
      page.getByRole('heading', { name: 'Season 1' }),
    );
    await expectCleanRoute(
      page,
      `/shows/s/${breakingBad.ids.slug}/season/1/episode/1`,
      page.getByRole('heading', { name: 'Pilot' }),
    );
    await expectCleanRoute(page, '/shows/history', page.getByText('Breaking Bad').first());
    await expectCleanRoute(
      page,
      '/lists?slug=keep-watching',
      page.getByRole('tab', { name: 'Keep watching' }),
    );
    await expectCleanRoute(page, '/statistics', page.getByText('Watched'));
    await expectCleanRoute(
      page,
      '/settings',
      page.getByRole('heading', { name: 'Settings', level: 1 }),
    );
    await expectCleanRoute(page, '/about', page.getByRole('link', { name: /Trakt/i }).first());

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
