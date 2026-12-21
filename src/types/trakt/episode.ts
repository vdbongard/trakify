import * as z from '@shared/zod';
import { idsSchema } from '@type/trakt/common';

export const episodeWatchedSchema = z.object({
  last_watched_at: z.iso.datetime().nullable(),
  number: z.number(),
  plays: z.number(),
});
export type EpisodeWatched = z.infer<typeof episodeWatchedSchema>;

export const seasonSchema = z.object({
  number: z.number(),
  ids: idsSchema.omit({ imdb: true, slug: true }),
});
export type Season = z.infer<typeof seasonSchema>;

export const seasonWatchedSchema = z.object({
  episodes: z.array(episodeWatchedSchema),
  number: z.number(),
});
export type SeasonWatched = z.infer<typeof seasonWatchedSchema>;

export const episodeSchema = z.object({
  ids: idsSchema.omit({ slug: true }),
  number: z.number(),
  season: z.number(),
  title: z.string().nullable(),
  first_aired: z.string().nullable().optional(),
  translations: z
    .array(
      z.object({
        language: z.string(),
        overview: z.string().nullable().optional(),
        title: z.string().nullable().optional(),
      }),
    )
    .optional(),
});
export type Episode = z.infer<typeof episodeSchema>;

export const episodeFullSchema = episodeSchema.extend({
  available_translations: z.array(z.string()).optional(),
  comment_count: z.number().optional(),
  first_aired: z.string().nullable(),
  number_abs: z.number().nullable().optional(),
  overview: z.string().nullable().optional(),
  rating: z.number().optional(),
  runtime: z.number().nullable().optional(),
  updated_at: z.iso.datetime().optional(),
  votes: z.number().optional(),
});
export type EpisodeFull = z.infer<typeof episodeFullSchema>;

export const episodeProgressSchema = z.object({
  completed: z.boolean(),
  last_watched_at: z.iso.datetime().nullable(),
  number: z.number(),
});
export type EpisodeProgress = z.infer<typeof episodeProgressSchema>;

export const seasonProgressSchema = z.object({
  aired: z.number(),
  completed: z.number(),
  episodes: z.array(episodeProgressSchema),
  number: z.number(),
  title: z.string().nullable(),
});
export type SeasonProgress = z.infer<typeof seasonProgressSchema>;
