import { TmdbShow } from '@type/tmdb/show';
import { Show } from '@type/trakt/show';
import type { CreateInfiniteQueryResult, InfiniteData } from '@tanstack/angular-query';

export interface Chip {
  name: string;
  slug: string;
  query: CreateInfiniteQueryResult<InfiniteData<ShowWithMeta[]>>;
}

export interface ShowWithMeta {
  show: Show;
  meta?: ShowMeta[];
  tmdbShow?: TmdbShow | null;
}

export interface ShowMeta {
  name: string;
}
