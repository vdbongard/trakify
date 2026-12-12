import { TmdbShow } from './Tmdb';
import { Show } from './Trakt';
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
