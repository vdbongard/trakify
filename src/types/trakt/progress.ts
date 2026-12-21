import * as z from '@shared/zod';
import { episodeSchema, seasonProgressSchema } from '@type/trakt/episode';
import { showSchema } from '@type/trakt/show';

export const showProgressSchema = z.object({
  aired: z.number(),
  completed: z.number(),
  last_episode: episodeSchema.nullable(),
  last_watched_at: z.iso.datetime().nullish(),
  next_episode: episodeSchema.nullable().optional(),
  reset_at: z.iso.datetime().nullable(),
  seasons: z.array(seasonProgressSchema).optional(),
});
export type ShowProgress = z.infer<typeof showProgressSchema>;

export const showProgressCompactSchema = z.object({
  aired: z.number(),
  completed: z.number(),
  last_episode: episodeSchema.nullable(),
  last_watched_at: z.iso.datetime().nullish(),
  next_episode: episodeSchema.nullable(),
  reset_at: z.null(),
  stats: z
    .object({
      play_count: z.number(),
      minutes_watched: z.number(),
      minutes_left: z.number().nullable().optional(),
    })
    .optional(),
});
export type ShowProgressCompact = z.infer<typeof showProgressCompactSchema>;

export const showProgressOverviewSchema = z.object({
  show: showSchema,
  progress: showProgressCompactSchema,
});
export type ShowProgressOverview = z.infer<typeof showProgressOverviewSchema>;
