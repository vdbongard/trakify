import { Theme } from '@type/Enum';
import type { Config } from '@type/Config';

export function createMockConfig(): Config {
  return {
    filters: [
      { category: 'hide', name: 'No new episodes', value: false },
      { category: 'show', name: 'No new episodes', value: false },
    ],
    sort: { values: ['Newest episode'], by: 'Newest episode' },
    sortOptions: [{ name: 'Favorites first', value: false }],
    upcomingFilters: [
      { category: 'hide', name: 'Watchlist items', value: false },
      { category: 'show', name: 'Watchlist items', value: false },
    ],
    theme: Theme.SYSTEM,
    language: 'en-US',
    viewTransitions: true,
    lastFetchedAt: {
      sync: null,
      progress: null,
      episodes: null,
      showProgress: {},
    },
  } as Config;
}
