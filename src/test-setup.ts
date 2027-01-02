import { beforeEach, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { resetRateLimit } from './app/core/http/rate-limit';

declare module 'vitest/browser' {
  interface BrowserCommands {
    blockExternalRequests: () => Promise<void>;
  }
}

const EXTERNAL_REQUESTS_BLOCKED = Symbol.for('trakify/external-requests-blocked');
const FAST_WAIT_FOR_PATCH = Symbol.for('trakify/fast-wait-for');
const DEFAULT_WAIT_FOR_INTERVAL_MS = 5;

const globalStore = globalThis as Record<PropertyKey, unknown>;

if (!globalStore[EXTERNAL_REQUESTS_BLOCKED]) {
  const registration = commands.blockExternalRequests().catch((error: unknown) => {
    delete globalStore[EXTERNAL_REQUESTS_BLOCKED];
    throw error;
  });
  globalStore[EXTERNAL_REQUESTS_BLOCKED] = registration;
}
await (globalStore[EXTERNAL_REQUESTS_BLOCKED] as Promise<void>);

beforeEach(() => {
  resetRateLimit();
});

if (!globalStore[FAST_WAIT_FOR_PATCH]) {
  globalStore[FAST_WAIT_FOR_PATCH] = true;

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
