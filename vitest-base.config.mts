import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    isolate: false,
    // Caps concurrent Playwright browser pages to reduce Vite server contention and TestBed init overhead.
    maxWorkers: Math.min(4, availableParallelism()),
    sequence: {
      shuffle: {
        files: Boolean(process.env['CI']),
      },
    },
  },
});
