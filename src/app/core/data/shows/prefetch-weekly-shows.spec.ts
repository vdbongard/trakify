import { API } from '@core/http/api';
import { SHOWS_PAGE_SIZE, TRAKT_CLIENT_ID } from '@constants';
import { toUrl } from '@core/http/to-url';
import {
  consumePrefetchedWeeklyShows,
  prefetchWeeklyShows,
  resetPrefetchedWeeklyShows,
  shouldPrefetchWeeklyShows,
} from './prefetch-weekly-shows';

describe('prefetchWeeklyShows', () => {
  const weeklyUrl = toUrl(API.showsWatched, ['weekly', 1, SHOWS_PAGE_SIZE]);

  beforeEach(() => {
    resetPrefetchedWeeklyShows();
    localStorage.removeItem('access_token');
  });

  afterEach(() => {
    resetPrefetchedWeeklyShows();
    localStorage.removeItem('access_token');
  });

  it('prefetches for logged-out / and /shows default weekly discovery routes only', () => {
    expect(shouldPrefetchWeeklyShows('/', '')).toBe(true);
    expect(shouldPrefetchWeeklyShows('/shows', '')).toBe(true);
    expect(shouldPrefetchWeeklyShows('/shows', '?slug=watched')).toBe(true);
    expect(shouldPrefetchWeeklyShows('/shows', '?slug=popular')).toBe(false);
    expect(shouldPrefetchWeeklyShows('/shows', '?q=breaking')).toBe(false);
    expect(shouldPrefetchWeeklyShows('/about', '')).toBe(false);

    localStorage.setItem('access_token', 'token');
    expect(shouldPrefetchWeeklyShows('/shows', '')).toBe(false);
  });

  it('starts the weekly Trakt fetch and hands off parsed JSON once to the matching URL', async () => {
    const payload = [{ watcher_count: 100 }];
    const fetchMock = vi.fn(
      async () =>
        ({
          ok: true,
          json: async () => payload,
        }) as Response,
    );

    prefetchWeeklyShows(fetchMock as unknown as typeof fetch, '/shows', '');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      weeklyUrl,
      expect.objectContaining({
        headers: expect.objectContaining({
          'trakt-api-version': '2',
        }),
      }),
    );

    expect(consumePrefetchedWeeklyShows('https://api.trakt.tv/shows/popular')).toBeUndefined();
    const consumed = consumePrefetchedWeeklyShows(weeklyUrl);
    expect(consumed).toBeDefined();
    await expect(consumed).resolves.toEqual(payload);
    expect(consumePrefetchedWeeklyShows(weeklyUrl)).toBeUndefined();
  });

  it('resolves undefined when the prefetched response is not ok or rejects', async () => {
    const errorFetch = vi.fn(async () => ({ ok: false }) as Response);
    prefetchWeeklyShows(errorFetch as unknown as typeof fetch, '/shows', '');
    await expect(consumePrefetchedWeeklyShows(weeklyUrl)).resolves.toBeUndefined();

    resetPrefetchedWeeklyShows();

    const rejectedFetch = vi.fn(async () => {
      throw new Error('offline');
    });
    prefetchWeeklyShows(rejectedFetch as unknown as typeof fetch, '/shows', '');
    await expect(consumePrefetchedWeeklyShows(weeklyUrl)).resolves.toBeUndefined();
  });

  it('prefers an already-started window prefetch and marks the shared slot consumed', async () => {
    const payload = [{ watcher_count: 42 }];
    window.trakifyWeeklyShowsPrefetch = {
      url: weeklyUrl,
      promise: Promise.resolve(payload),
      startedAt: Date.now(),
    };
    const fetchMock = vi.fn();

    prefetchWeeklyShows(fetchMock as unknown as typeof fetch, '/shows', '');
    expect(fetchMock).not.toHaveBeenCalled();

    const consumed = consumePrefetchedWeeklyShows(weeklyUrl);
    expect(consumed).toBeDefined();
    await expect(consumed).resolves.toEqual(payload);
    expect(window.trakifyWeeklyShowsPrefetch).toBeNull();
    expect('trakifyWeeklyShowsPrefetch' in window).toBe(true);

    // A second call after consumption does not re-issue a prefetch.
    prefetchWeeklyShows(fetchMock as unknown as typeof fetch, '/shows', '');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignores stale prefetched entries older than the TTL', () => {
    window.trakifyWeeklyShowsPrefetch = {
      url: weeklyUrl,
      promise: Promise.resolve([{ watcher_count: 1 }]),
      startedAt: 1_000,
    };

    expect(consumePrefetchedWeeklyShows(weeklyUrl, 40_000)).toBeUndefined();
    expect(window.trakifyWeeklyShowsPrefetch).toBeNull();
  });

  it('keeps public/prefetch-shows.js aligned with TRAKT_CLIENT_ID and the weekly discovery URL', async () => {
    const response = await fetch('/prefetch-shows.js');
    expect(response.ok).toBe(true);
    const script = await response.text();
    expect(script).toContain(weeklyUrl);
    expect(script).toContain(TRAKT_CLIENT_ID);
    expect(script).toContain("'trakifyWeeklyShowsPrefetch' in window");
  });
});
