import { mockShow } from './mockShow';
import type { ShowProgressCompact } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';

export function makeShow(id: number, title: string): Show {
  return {
    ...mockShow,
    title,
    ids: { ...mockShow.ids, trakt: id, slug: `show-${id}`, tmdb: id },
  };
}

export function makeCompact(aired: number, completed: number): ShowProgressCompact {
  return {
    aired,
    completed,
    last_episode: null,
    last_watched_at: null,
    next_episode: null,
    reset_at: null,
  };
}
