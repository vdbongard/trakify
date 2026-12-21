import { API } from '@shared/api';
import { SHOWS_PAGE_SIZE } from '@constants';
import { toUrl } from '@helper/toUrl';
import {
  consumePrefetchedWeeklyShows,
  prefetchWeeklyShows,
  resetPrefetchedWeeklyShows,
  shouldPrefetchWeeklyShows,
} from './prefetchWeeklyShows';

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

    const rejectedFetch = vi.fn(async () => {
      throw new Error('offline');
    });
    prefetchWeeklyShows(rejectedFetch as unknown as typeof fetch, '/shows', '');
    await expect(consumePrefetchedWeeklyShows(weeklyUrl)).resolves.toBeUndefined();
  });
});
