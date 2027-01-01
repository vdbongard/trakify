import { availableParallelism } from 'node:os';
import type { BrowserContext } from 'playwright';
import type { BrowserCommandContext } from 'vitest/node';
import { defineConfig } from 'vitest/config';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export default defineConfig({
  test: {
    isolate: false,
    // Caps concurrent Playwright browser pages to reduce Vite server contention and TestBed init overhead.
    maxWorkers: Math.min(4, availableParallelism()),
    browser: {
      commands: {
        blockExternalRequests,
      },
    },
    sequence: {
      shuffle: {
        files: Boolean(process.env['CI']),
      },
    },
  },
});

const blockedContexts = new WeakMap<BrowserContext, Promise<void>>();

async function blockExternalRequests({ context }: BrowserCommandContext): Promise<void> {
  const existing = blockedContexts.get(context);
  if (existing) return existing;

  const registration = context
    .route(
      (url) =>
        (url.protocol === 'http:' || url.protocol === 'https:') && !LOCAL_HOSTS.has(url.hostname),
      async (route) => {
        const resourceType = route.request().resourceType();
        if (resourceType === 'image') {
          // Intentionally leave external image routes unsettled so Chromium never caches live 404s
          // or fires unsolicited load/error events; Vitest closes pages/contexts directly on teardown
          // (avoid unrouteAll() with default behavior: 'wait' on this context).
          return;
        }
        if (resourceType === 'document') {
          await route.fulfill({ status: 200, contentType: 'text/html', body: '' });
          return;
        }
        await route.abort();
      },
    )
    .catch((error: unknown) => {
      blockedContexts.delete(context);
      throw error;
    });

  blockedContexts.set(context, registration);
  return registration;
}
