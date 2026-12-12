import type { Show } from '@type/Trakt';
import type { List, ListItem } from '@type/TraktList';

export function toOptimisticSlug(name: string | undefined, tempId: number): string {
  const base = (name ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return base || `list-${Math.abs(tempId)}`;
}

export function createOptimisticList(input: Partial<List>, tempId: number): List {
  const now = new Date().toISOString();
  return {
    allow_comments: input.allow_comments ?? true,
    comment_count: 0,
    created_at: now,
    description: input.description ?? null,
    display_numbers: input.display_numbers ?? false,
    ids: {
      trakt: tempId,
      slug: input.ids?.slug ?? toOptimisticSlug(input.name, tempId),
    },
    item_count: 0,
    likes: 0,
    name: input.name ?? '',
    privacy: input.privacy ?? 'private',
    sort_by: 'rank',
    sort_how: 'asc',
    type: 'personal',
    updated_at: now,
    user: input.user ?? {
      ids: { slug: 'me' },
      name: '',
      private: false,
      username: 'me',
      vip: false,
      vip_ep: false,
    },
  };
}

export function createOptimisticListItem(show: Show, rank: number): ListItem {
  return {
    id: show.ids.trakt,
    listed_at: new Date().toISOString(),
    notes: null,
    rank,
    show,
    type: 'show',
  };
}
