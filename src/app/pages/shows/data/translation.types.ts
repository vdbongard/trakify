import type { queryKeys } from '@shared/query-keys';
import type { Translation } from '@type/Trakt';

export type TranslationEntry = Translation | null;

export interface TranslationQueryOptions<TKey extends readonly unknown[]> {
  queryKey: TKey;
  queryFn: () => Promise<TranslationEntry>;
  enabled: boolean;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  retry: false;
  meta: { persist: true };
}

export type ShowTranslationQueryOptions = TranslationQueryOptions<
  ReturnType<typeof queryKeys.showTranslation>
>;

export type EpisodeTranslationQueryOptions = TranslationQueryOptions<
  ReturnType<typeof queryKeys.episodeTranslation>
>;
