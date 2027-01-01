import { beforeAll, beforeEach, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { resetRateLimit } from '@operator/rateLimit';

declare module 'vitest/browser' {
  interface BrowserCommands {
    blockExternalRequests: () => Promise<void>;
  }
}

const EXTERNAL_REQUESTS_BLOCKED = Symbol.for('trakify/external-requests-blocked');

beforeAll(async () => {
  const globalStore = globalThis as Record<PropertyKey, unknown>;
  if (globalStore[EXTERNAL_REQUESTS_BLOCKED]) return;
  await commands.blockExternalRequests();
  globalStore[EXTERNAL_REQUESTS_BLOCKED] = true;
});

beforeEach(() => {
  resetRateLimit();
});

const FAST_WAIT_FOR_PATCH = Symbol.for('trakify/fast-wait-for');
const DEFAULT_WAIT_FOR_INTERVAL_MS = 5;

if (!(globalThis as Record<PropertyKey, unknown>)[FAST_WAIT_FOR_PATCH]) {
  (globalThis as Record<PropertyKey, unknown>)[FAST_WAIT_FOR_PATCH] = true;

  const originalWaitFor = vi.waitFor.bind(vi);

  // Vitest's default 50ms poll interval adds 50ms idle sleep per async assertion across 100+ calls.
  vi.waitFor = ((
    callback: Parameters<typeof vi.waitFor>[0],
    options?: Parameters<typeof vi.waitFor>[1],
  ): ReturnType<typeof vi.waitFor> => {
    if (vi.isFakeTimers()) {
      return originalWaitFor(callback, options);
    }

    if (typeof options === 'number') {
      return originalWaitFor(callback, {
        timeout: options,
        interval: DEFAULT_WAIT_FOR_INTERVAL_MS,
      });
    }

    return originalWaitFor(callback, {
      interval: DEFAULT_WAIT_FOR_INTERVAL_MS,
      ...options,
    });
  }) as typeof vi.waitFor;
}
