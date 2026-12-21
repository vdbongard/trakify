import { SHOWS_PAGE_SIZE } from '@constants';
import { API } from '@shared/api';
import { Config } from '@shared/config';
import { toUrl } from '@helper/toUrl';

interface PrefetchedRequest {
  url: string;
  promise: Promise<unknown>;
}

declare global {
  interface Window {
    trakifyWeeklyShowsPrefetch?: PrefetchedRequest;
  }
}

let inflightPrefetch: PrefetchedRequest | undefined;

function readWindowPrefetch(): PrefetchedRequest | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.trakifyWeeklyShowsPrefetch;
}

function clearWindowPrefetch(): void {
  if (typeof window !== 'undefined') {
    delete window.trakifyWeeklyShowsPrefetch;
  }
}

function hasStoredAccessToken(): boolean {
  try {
    return Boolean(globalThis.localStorage?.getItem('access_token'));
  } catch {
    return false;
  }
}

export function shouldPrefetchWeeklyShows(pathname: string, search: string): boolean {
  if (pathname !== '/' && pathname !== '/shows') return false;
  if (hasStoredAccessToken()) return false;

  const params = new URLSearchParams(search);
  if (params.get('q')) return false;
  const slug = params.get('slug');
  return !slug || slug === 'watched';
}

export function prefetchWeeklyShows(
  fetchFn: typeof fetch | undefined = globalThis.fetch,
  pathname = globalThis.location?.pathname ?? '',
  search = globalThis.location?.search ?? '',
): void {
  if (readWindowPrefetch()) return;
  if (typeof fetchFn !== 'function') return;
  if (!shouldPrefetchWeeklyShows(pathname, search)) return;

  const url = toUrl(API.showsWatched, ['weekly', 1, SHOWS_PAGE_SIZE]);
  const promise = fetchFn(url, {
    headers: Config.traktOptions.headers as Record<string, string>,
  })
    .then((response) => (response.ok ? response.json() : undefined))
    .catch(() => undefined);

  inflightPrefetch = { url, promise };
}

export function consumePrefetchedWeeklyShows(url: string): Promise<unknown> | undefined {
  const windowPrefetch = readWindowPrefetch();
  if (windowPrefetch && windowPrefetch.url === url) {
    clearWindowPrefetch();
    return windowPrefetch.promise;
  }
  if (!inflightPrefetch || inflightPrefetch.url !== url) return undefined;
  const { promise } = inflightPrefetch;
  inflightPrefetch = undefined;
  return promise;
}

export function resetPrefetchedWeeklyShows(): void {
  inflightPrefetch = undefined;
  clearWindowPrefetch();
}
