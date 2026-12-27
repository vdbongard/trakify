import { expect, type Locator, type Page, type Route } from '@playwright/test';
import {
  makeShowProgress,
  makeTmdbEpisode,
  makeTmdbShow,
  makeWatchlistItem,
  type Show,
} from './fixtures';

export const traktBaseUrl = 'https://api.trakt.tv';
export const tmdbBaseUrl = 'https://api.themoviedb.org/3';
export const tmdbImageBaseUrl = 'https://image.tmdb.org';

type RequestMatcher = (url: URL) => boolean;

interface ResponseGate {
  wait: Promise<void>;
  release(): void;
}

export function createResponseGate(): ResponseGate {
  let release = (): void => undefined;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

export async function blockExternalTraffic(page: Page): Promise<void> {
  const empty = (route: Route): Promise<void> =>
    route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });

  await page.route(`${traktBaseUrl}/**`, empty);
  await page.route(`${tmdbBaseUrl}/**`, empty);
  await page.route(`${tmdbImageBaseUrl}/**`, (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TRANSPARENT_PNG }),
  );
}

const TMDB_POSTER_SIZES: ReadonlyMap<string, { width: number; height: number }> = new Map([
  ['w92', { width: 92, height: 138 }],
  ['w154', { width: 154, height: 231 }],
  ['w185', { width: 185, height: 278 }],
  ['w342', { width: 342, height: 513 }],
  ['w500', { width: 500, height: 750 }],
  ['w780', { width: 780, height: 1170 }],
]);

async function fulfillSvgPlaceholder(
  route: Route,
  width: number,
  height: number,
  gate?: Promise<void>,
): Promise<void> {
  await gate;
  const body = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"></svg>`;
  await route.fulfill({ status: 200, contentType: 'image/svg+xml', body });
}

export async function mockTmdbImageSize(
  page: Page,
  size: string,
  width: number,
  height: number,
  gate?: Promise<void>,
): Promise<void> {
  await page.route(`${tmdbImageBaseUrl}/t/p/${size}/**`, (route) =>
    fulfillSvgPlaceholder(route, width, height, gate),
  );
}

export async function mockTmdbPosterSizes(page: Page): Promise<void> {
  await page.route(`${tmdbImageBaseUrl}/t/p/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const size = pathname.split('/')[3];
    const dimensions = size ? TMDB_POSTER_SIZES.get(size) : undefined;
    if (!dimensions) {
      await route.fallback();
      return;
    }
    await fulfillSvgPlaceholder(route, dimensions.width, dimensions.height);
  });
}

export function trackPosterRequestsAndImageWarnings(page: Page): {
  posterRequests: string[];
  ngImageWarnings: string[];
} {
  const posterRequests: string[] = [];
  const ngImageWarnings: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(`${tmdbImageBaseUrl}/t/p/`)) {
      posterRequests.push(request.url());
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.text().includes('NG029')) {
      ngImageWarnings.push(`[${msg.type()}] ${msg.text()}`);
    }
  });
  return { posterRequests, ngImageWarnings };
}

export async function expectLoadedResponsivePoster(
  poster: Locator,
  options: { posterPath: string; expectedSize: string; expectedWidth: number },
): Promise<void> {
  await expect(poster).toBeVisible();
  await expect(poster).toHaveAttribute(
    'sizes',
    '(min-width: 1200px) 160px, (min-width: 576px) 128px, 80px',
  );
  for (const width of [92, 154, 185, 342, 500]) {
    await expect(poster).toHaveAttribute(
      'srcset',
      new RegExp(`/w${width}${options.posterPath.replaceAll('.', '\\.')} ${width}w`),
    );
  }
  await expect
    .poll(() =>
      poster.evaluate((img: HTMLImageElement) => ({
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        renderedWidth: Math.round(img.getBoundingClientRect().width),
        currentSrc: img.currentSrc,
      })),
    )
    .toEqual({
      complete: true,
      naturalWidth: options.expectedWidth,
      renderedWidth: options.expectedWidth,
      currentSrc: `${tmdbImageBaseUrl}/t/p/${options.expectedSize}${options.posterPath}`,
    });
}

export function pathEquals(path: string): RequestMatcher {
  return (url: URL) => url.pathname === path;
}

export function pathStartsWith(prefix: string): RequestMatcher {
  return (url: URL) => url.pathname.startsWith(prefix);
}

async function fulfillWithJson(route: Route, json: unknown, status = 200): Promise<void> {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: typeof json === 'string' ? json : JSON.stringify(json),
  });
}

async function mockApi(
  page: Page,
  baseUrl: string,
  matches: RequestMatcher,
  json: unknown,
  {
    method = 'GET',
    status = 200,
    delayMs = 0,
    gate,
  }: {
    method?: 'GET' | 'POST' | 'DELETE';
    status?: number;
    delayMs?: number;
    gate?: Promise<void>;
  } = {},
): Promise<void> {
  await page.route(`${baseUrl}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === method && matches(url)) {
      if (gate) await gate;
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      await fulfillWithJson(route, json, status);
    } else {
      await route.fallback();
    }
  });
}

export function mockTrakt(
  page: Page,
  matches: RequestMatcher,
  json: unknown,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    status?: number;
    delayMs?: number;
    gate?: Promise<void>;
  } = {},
): Promise<void> {
  return mockApi(page, traktBaseUrl, matches, json, options);
}

export function mockTmdb(
  page: Page,
  matches: RequestMatcher,
  json: unknown,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    status?: number;
    delayMs?: number;
    gate?: Promise<void>;
  } = {},
): Promise<void> {
  return mockApi(page, tmdbBaseUrl, matches, json, options);
}

export async function mockFirstEpisode(page: Page, show: Show): Promise<void> {
  await mockTrakt(page, pathEquals(`/shows/${show.ids.trakt}/seasons/1/episodes/1`), {
    ids: show.ids,
    season: 1,
    number: 1,
    title: 'Pilot',
    first_aired: '2008-01-20T19:00:00.000Z',
  });
  await mockTmdb(page, pathEquals(`/3/tv/${show.ids.tmdb}/season/1/episode/1`), {
    ...makeTmdbEpisode(show, 1, 1),
    still_path: null,
  });
}

const DEFAULT_TMDB_SHOW_DETAIL: Record<string, unknown> = {
  aggregate_credits: { cast: [] },
  external_ids: {
    facebook_id: null,
    freebase_id: null,
    freebase_mid: null,
    imdb_id: null,
    instagram_id: null,
    tvdb_id: null,
    tvrage_id: null,
    twitter_id: null,
  },
  videos: { results: [] },
};

export async function mockTmdbShow(
  page: Page,
  show: Show,
  summary: Record<string, unknown> = makeTmdbShow(show),
  detail: Record<string, unknown> = {},
): Promise<void> {
  await mockTmdb(
    page,
    (url) =>
      url.pathname === `/3/tv/${show.ids.tmdb}` && !url.searchParams.has('append_to_response'),
    summary,
  );
  await mockTmdb(
    page,
    (url) =>
      url.pathname === `/3/tv/${show.ids.tmdb}` &&
      url.searchParams.get('append_to_response') === 'videos,external_ids,aggregate_credits',
    { ...summary, ...DEFAULT_TMDB_SHOW_DETAIL, ...detail },
  );
}

export async function mockShowPageApi(page: Page, show: Show, progress?: unknown): Promise<void> {
  await mockTrakt(page, pathEquals(`/shows/${show.ids.slug}`), {
    ...show,
    overview: 'A chemistry teacher turned methamphetamine manufacturer.',
  });
  await mockTrakt(
    page,
    pathEquals(`/shows/${show.ids.trakt}/progress/watched`),
    progress ?? makeShowProgress(show, { completed: 0 }),
  );
  await mockTmdbShow(page, show);
  await mockFirstEpisode(page, show);
}

export function mockWatchlistAdd(page: Page, show: Show): void {
  void mockTrakt(
    page,
    pathEquals('/sync/watchlist'),
    {
      added: { movies: [], episodes: [], shows: [{ ids: show.ids }] },
      not_found: { movies: [], episodes: [], shows: [] },
    },
    { method: 'POST' },
  );
  void mockTrakt(page, pathEquals('/users/me/watchlist/shows'), [makeWatchlistItem(show)]);
}

export function mockWatchlistRemove(page: Page, show: Show): void {
  void mockTrakt(
    page,
    pathEquals('/sync/watchlist/remove'),
    {
      removed: { movies: [], episodes: [], shows: [{ ids: show.ids }] },
      not_found: { movies: [], episodes: [], shows: [] },
    },
    { method: 'POST' },
  );
  void mockTrakt(page, pathEquals('/users/me/watchlist/shows'), []);
}

export function mockEpisodeHistoryActions(page: Page): void {
  void mockTrakt(
    page,
    pathEquals('/sync/history'),
    { added: { episodes: [] }, not_found: { episodes: [] } },
    { method: 'POST' },
  );
  void mockTrakt(
    page,
    pathEquals('/sync/history/remove'),
    { deleted: { episodes: [] }, not_found: { episodes: [] } },
    { method: 'POST' },
  );
}
