import * as z from '@shared/zod';
import { showFullSchema, showSchema } from '@type/trakt/show';

export const showSearchSchema = z.object({
  score: z.number(),
  show: showSchema,
  type: z.literal('show'),
});
export type ShowSearch = z.infer<typeof showSearchSchema>;

export const trendingShowSchema = z.object({
  watchers: z.number(),
  show: showSchema,
});
export type TrendingShow = z.infer<typeof trendingShowSchema>;

export const recommendedShowSchema = z.object({
  user_count: z.number(),
  show: showSchema,
});
export type RecommendedShow = z.infer<typeof recommendedShowSchema>;

export const anticipatedShowSchema = z.object({
  list_count: z.number(),
  show: showFullSchema,
});
export type AnticipatedShow = z.infer<typeof anticipatedShowSchema>;

export const showWatchedOrPlayedAllSchema = z.object({
  watcher_count: z.number().nullable(),
  play_count: z.number().nullable(),
  collected_count: z.number().nullable(),
  collector_count: z.number().nullable(),
  show: showSchema,
});
export type ShowWatchedOrPlayedAll = z.infer<typeof showWatchedOrPlayedAllSchema>;
