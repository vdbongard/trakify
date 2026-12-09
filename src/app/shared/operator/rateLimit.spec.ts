import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, Observable } from 'rxjs';
import { delayedResponse, retryAfter429 } from '@shared/mocks/mockRateLimit';
import { DEFAULT_RATE_LIMIT_CONFIG, RateLimitConfig, rateLimit } from './rateLimit';

describe('rateLimit', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('concurrency', () => {
    it('never exceeds the configured number of requests in flight', async () => {
      vi.useFakeTimers();

      const config: RateLimitConfig = { ...DEFAULT_RATE_LIMIT_CONFIG, concurrency: 8 };
      const tracking = { inFlight: 0, maxInFlight: 0 };

      const resultsPromise = Promise.all(
        Array.from({ length: 12 }, (_, value) =>
          firstValueFrom(delayedResponse(value, 100, tracking).pipe(rateLimit(config))),
        ),
      );

      await vi.advanceTimersByTimeAsync(1000);

      await expect(resultsPromise).resolves.toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      expect(tracking.maxInFlight).toBeLessThanOrEqual(config.concurrency);
      expect(tracking.maxInFlight).toBe(config.concurrency);
      expect(tracking.inFlight).toBe(0);
    });
  });

  describe('429 retry', () => {
    it('retries a 429 honoring Retry-After and succeeds after exponential backoff', async () => {
      vi.useFakeTimers();

      let calls = 0;
      const config: RateLimitConfig = { ...DEFAULT_RATE_LIMIT_CONFIG, random: () => 0.5 };
      const source = new Observable<number>((subscriber) => {
        calls += 1;
        if (calls < 3) {
          subscriber.error(retryAfter429('1'));
          return;
        }
        subscriber.next(42);
        subscriber.complete();
      });

      const resultPromise = firstValueFrom(source.pipe(rateLimit(config)));

      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toBe(1);

      await vi.advanceTimersByTimeAsync(999);
      expect(calls).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toBe(2);

      await vi.advanceTimersByTimeAsync(1999);
      expect(calls).toBe(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toBe(3);

      await expect(resultPromise).resolves.toBe(42);
    });

    it('retries a network-level failure (status 0) and succeeds after backoff', async () => {
      vi.useFakeTimers();

      let calls = 0;
      const config: RateLimitConfig = { ...DEFAULT_RATE_LIMIT_CONFIG, random: () => 0.5 };
      const source = new Observable<number>((subscriber) => {
        calls += 1;
        if (calls < 3) {
          subscriber.error(new HttpErrorResponse({ status: 0 }));
          return;
        }
        subscriber.next(42);
        subscriber.complete();
      });

      const resultPromise = firstValueFrom(source.pipe(rateLimit(config)));

      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toBe(1);

      await vi.advanceTimersByTimeAsync(1000);
      expect(calls).toBe(2);

      await vi.advanceTimersByTimeAsync(2000);
      expect(calls).toBe(3);

      await expect(resultPromise).resolves.toBe(42);
    });
  });
});
