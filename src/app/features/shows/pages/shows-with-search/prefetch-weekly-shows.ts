import { SHOWS_PAGE_SIZE } from '@constants';
import { API } from '@core/http/api';
import { Config } from '@core/config/config';
import { toUrl } from '@core/http/to-url';

const PREFETCH_TTL_MS = 30_000;

declare global {
  interface Window {
    trakifyWeeklyShowsPrefetch?: PrefetchedRequest | null;
  }
}

export function shouldPrefetchWeeklyShows(pathname: string, search: string): boolean {
  if (pathname !== '/' && pathname !== '/shows') return false;
  if (hasStoredAccessToken()) return false;

  const searchParams = new URLSearchParams(search);
  if (searchParams.get('q')) return false;
  const slug = searchParams.get('slug');
  return !slug || slug === 'watched';
}

export function prefetchWeeklyShows(
  fetchFunction: typeof fetch | undefined = globalThis.fetch,
  pathname = readDefaultPathname(),
  search = readDefaultSearch(),
): void {
  if (hasWindowSlot() || typeof fetchFunction !== 'function') return;
  if (!shouldPrefetchWeeklyShows(pathname, search)) return;

  const url = toUrl(API.showsWatched, ['weekly', 1, SHOWS_PAGE_SIZE]);
  const promise = fetchFunction(url, {
    headers: Config.traktOptions.headers as Record<string, string>,
  })
    .then((response) => (response.ok ? response.json() : undefined))
    .catch(() => undefined);

  if (typeof window !== 'undefined') {
    window.trakifyWeeklyShowsPrefetch = { url, promise, startedAt: Date.now() };
  }
}

export function consumePrefetchedWeeklyShows(
  url: string,
  now = Date.now(),
): Promise<unknown> | undefined {
  const prefetched = readWindowPrefetch();
  if (!prefetched || prefetched.url !== url) return undefined;

  markWindowPrefetchConsumed();
  if (prefetched.startedAt !== undefined && now - prefetched.startedAt > PREFETCH_TTL_MS) {
    return undefined;
  }
  return prefetched.promise;
}

export function resetPrefetchedWeeklyShows(): void {
  if (typeof window !== 'undefined') {
    delete window.trakifyWeeklyShowsPrefetch;
  }
}

interface PrefetchedRequest {
  url: string;
  promise: Promise<unknown>;
  startedAt?: number;
}

function readDefaultPathname(): string {
  return globalThis.location?.pathname ?? '';
}

function readDefaultSearch(): string {
  return globalThis.location?.search ?? '';
}

function hasWindowSlot(): boolean {
  return typeof window !== 'undefined' && 'trakifyWeeklyShowsPrefetch' in window;
}

function readWindowPrefetch(): PrefetchedRequest | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.trakifyWeeklyShowsPrefetch ?? undefined;
}

function markWindowPrefetchConsumed(): void {
  if (typeof window !== 'undefined') {
    window.trakifyWeeklyShowsPrefetch = null;
  }
}

function hasStoredAccessToken(): boolean {
  try {
    return Boolean(globalThis.localStorage?.getItem('access_token'));
  } catch {
    return false;
  }
}
