import { availableParallelism } from 'node:os';
import type { BrowserContext } from 'playwright';
import type { BrowserCommand } from 'vitest/node';
import { defineConfig } from 'vitest/config';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const blockedContexts = new WeakSet<BrowserContext>();

const blockExternalRequests: BrowserCommand<[]> = async ({ context }) => {
  if (blockedContexts.has(context)) return;
  blockedContexts.add(context);

  await context.route(
    (url) =>
      (url.protocol === 'http:' || url.protocol === 'https:') && !LOCAL_HOSTS.has(url.hostname),
    async (route) => {
      const resourceType = route.request().resourceType();
      if (resourceType === 'image') {
        // Keep fake external artwork URLs pending so Chromium never caches live 404s or fires
        // unsolicited load/error events; tests dispatch load/error explicitly when needed.
        return;
      }
      if (resourceType === 'document') {
        await route.fulfill({ status: 200, contentType: 'text/html', body: '' });
        return;
      }
      await route.abort();
    },
  );
};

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
