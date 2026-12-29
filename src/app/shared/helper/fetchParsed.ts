import { lastValueFrom, map, Observable } from 'rxjs';
import type { ZodType } from '@shared/zod';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit, type RateLimitConfig } from '@operator/rateLimit';

export interface FetchParsedBaseOptions {
  rateLimit?: boolean | RateLimitConfig;
}

export interface FetchParsedOptions<
  TResponse,
  TParsed = TResponse,
  TResult = TParsed,
> extends FetchParsedBaseOptions {
  transformBeforeParse?: (response: TResponse) => TParsed;
  transformAfterParse?: (parsed: TParsed) => TResult;
}

export function pipeParsed<T>(
  request: Observable<T>,
  schema?: ZodType,
  rateLimitOption?: boolean | RateLimitConfig,
): Observable<T> {
  const parsed = request.pipe(parseResponse(schema));
  if (!rateLimitOption) return parsed;
  return parsed.pipe(rateLimit(rateLimitOption === true ? undefined : rateLimitOption));
}

export function fetchParsed<TResponse, TParsed, TResult>(
  request: Observable<TResponse>,
  schema: ZodType | undefined,
  options: FetchParsedBaseOptions & {
    transformBeforeParse: (response: TResponse) => TParsed;
    transformAfterParse: (parsed: TParsed) => TResult;
  },
): Promise<TResult>;
export function fetchParsed<TResponse, TParsed>(
  request: Observable<TResponse>,
  schema: ZodType | undefined,
  options: FetchParsedBaseOptions & { transformBeforeParse: (response: TResponse) => TParsed },
): Promise<TParsed>;
export function fetchParsed<TResponse, TResult>(
  request: Observable<TResponse>,
  schema: ZodType | undefined,
  options: FetchParsedBaseOptions & { transformAfterParse: (parsed: TResponse) => TResult },
): Promise<TResult>;
export function fetchParsed<TResponse>(
  request: Observable<TResponse>,
  schema?: ZodType,
  options?: FetchParsedBaseOptions,
): Promise<TResponse>;
export function fetchParsed<TResponse, TParsed = TResponse, TResult = TParsed>(
  request: Observable<TResponse>,
  schema?: ZodType,
  options?: FetchParsedOptions<TResponse, TParsed, TResult>,
): Promise<TResult> {
  const prepared: Observable<TParsed> = options?.transformBeforeParse
    ? request.pipe(map(options.transformBeforeParse))
    : (request as unknown as Observable<TParsed>);
  const parsed = prepared.pipe(parseResponse(schema));
  const mapped: Observable<TResult> = options?.transformAfterParse
    ? parsed.pipe(map(options.transformAfterParse))
    : (parsed as unknown as Observable<TResult>);
  const limited = options?.rateLimit
    ? mapped.pipe(rateLimit(options.rateLimit === true ? undefined : options.rateLimit))
    : mapped;
  return lastValueFrom(limited);
}
