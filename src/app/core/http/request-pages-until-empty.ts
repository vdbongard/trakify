import type { HttpClient } from '@angular/common/http';
import { lastValueFrom, map, Observable, of, switchMap } from 'rxjs';
import { TRAKT_PAGE_SIZE } from '@constants';
import { pipeParsed } from './fetch-parsed';
import { toUrl } from './to-url';
import type { RateLimitConfig } from './rate-limit';
import type { ZodType } from './zod';

export function requestPagesUntilEmpty<T>(
  fetchPage: (page: number) => Observable<T[]>,
): Observable<T[]> {
  const walk = (page: number): Observable<T[]> =>
    fetchPage(page).pipe(
      switchMap((items) =>
        items.length === 0 ? of(items) : walk(page + 1).pipe(map((rest) => [...items, ...rest])),
      ),
    );

  return walk(1);
}

export function fetchPaginated<T>(
  http: HttpClient,
  urlTemplate: string,
  schema: ZodType,
  options?: { pageSize?: number; rateLimit?: boolean | RateLimitConfig },
): Promise<T[]> {
  const pageSize = options?.pageSize ?? TRAKT_PAGE_SIZE;
  const rateLimitOption = options?.rateLimit ?? true;
  return lastValueFrom(
    requestPagesUntilEmpty<T>((page) =>
      pipeParsed(http.get<T[]>(toUrl(urlTemplate, [page, pageSize])), schema, rateLimitOption),
    ),
  );
}
