import { defer, of, Subject } from 'rxjs';
import * as z from '@shared/zod';
import { resetRateLimit, type RateLimitConfig } from '@operator/rateLimit';
import { fetchParsed } from './fetchParsed';

describe('fetchParsed', () => {
  afterEach(() => {
    resetRateLimit();
  });

  it('resolves the validated response behind a promise seam', async () => {
    const promise = fetchParsed(of({ a: 1 }), z.object({ a: z.number() }));

    expect(promise).toBeInstanceOf(Promise);
    await expect(promise).resolves.toEqual({ a: 1 });
  });

  it('applies transformBeforeParse before validation and transformAfterParse after', async () => {
    const result = await fetchParsed(of([{ value: 5 }]), z.object({ value: z.number() }), {
      transformBeforeParse: (items) => items[0],
      transformAfterParse: (item) => item.value * 2,
    });

    expect(result).toBe(10);
  });

  it('applies the provided rateLimit configuration to concurrent requests', async () => {
    const config: RateLimitConfig = {
      concurrency: 1,
      attempts: 1,
      retryAfterFloorMs: 10,
      retryAfterCapMs: 10,
      backoffMultiplier: 1,
      random: () => 0.5,
    };

    const first = new Subject<{ id: number }>();
    const started: number[] = [];

    const firstPromise = fetchParsed(
      defer(() => {
        started.push(1);
        return first.asObservable();
      }),
      z.object({ id: z.number() }),
      { rateLimit: config },
    );

    const secondPromise = fetchParsed(
      defer(() => {
        started.push(2);
        return of({ id: 2 });
      }),
      z.object({ id: z.number() }),
      { rateLimit: config },
    );

    await Promise.resolve();
    expect(started).toEqual([1]);

    first.next({ id: 1 });
    first.complete();

    await expect(firstPromise).resolves.toEqual({ id: 1 });
    await expect(secondPromise).resolves.toEqual({ id: 2 });
    expect(started).toEqual([1, 2]);
  });

  it('uses the default rate limiter when rateLimit is true', async () => {
    const result = await fetchParsed(of({ id: 7 }), z.object({ id: z.number() }), {
      rateLimit: true,
    });

    expect(result).toEqual({ id: 7 });
  });
});
