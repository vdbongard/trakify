import * as z from '@shared/zod';
import { idsSchema } from '@type/trakt/common';
import { episodeSchema, seasonWatchedSchema } from '@type/trakt/episode';

export const showSchema = z.object({
  ids: idsSchema,
  title: z.string(),
  year: z.number().nullable(),
  aired_episodes: z.number().nullish(),
});
export type Show = z.infer<typeof showSchema>;

const showPersonEntrySchema = z.object({
  person: z.object({
    ids: z.object({
      slug: z.string(),
      tmdb: z.number().nullable().optional(),
    }),
  }),
});

export const showPeopleSchema = z.object({
  cast: z.array(showPersonEntrySchema).nullable().optional(),
  crew: z.record(z.string(), z.array(showPersonEntrySchema)).nullable().optional(),
});
export type ShowPeople = z.infer<typeof showPeopleSchema>;

export const showFullSchema = showSchema.extend({
  tagline: z.string().nullable().optional(),
  overview: z.string().nullable().optional(),
  runtime: z.number().nullable().optional(),
  country: z.string().nullable().optional(),
  trailer: z.string().nullable().optional(),
  homepage: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  rating: z.number().nullable().optional(),
  votes: z.number().nullable().optional(),
  comment_count: z.number().nullable().optional(),
  updated_at: z.iso.datetime().nullable().optional(),
  language: z.string().nullable().optional(),
  languages: z.array(z.string()).nullable().optional(),
  available_translations: z.array(z.string()).nullable().optional(),
  genres: z.array(z.string()).nullable().optional(),
  subgenres: z.array(z.string()).nullable().optional(),
  original_title: z.string().nullable().optional(),
  social_ids: z
    .object({
      twitter: z.string().nullable().optional(),
      facebook: z.string().nullable().optional(),
      instagram: z.string().nullable().optional(),
      wikipedia: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  images: z
    .object({
      fanart: z.array(z.string()).nullable().optional(),
      poster: z.array(z.string()).nullable().optional(),
      logo: z.array(z.string()).nullable().optional(),
      banner: z.array(z.string()).nullable().optional(),
      thumb: z.array(z.string()).nullable().optional(),
      clearart: z.array(z.string()).nullable().optional(),
    })
    .nullable()
    .optional(),
  colors: z
    .object({
      poster: z.array(z.string()).nullable().optional(),
    })
    .nullable()
    .optional(),
  first_aired: z.string().nullable().optional(),
  aired_episodes: z.number().nullable().optional(),
  certification: z.string().nullable().optional(),
  airs: z
    .object({
      day: z.string().nullable().optional(),
      time: z.string().nullable().optional(),
      timezone: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  network: z.string().nullable().optional(),
});

export const historyPlaySchema = z.object({
  action: z.string(),
  episode: episodeSchema,
  id: z.number(),
  show: showSchema,
  type: z.literal('episode'),
  watched_at: z.iso.datetime(),
});
export type HistoryPlay = z.infer<typeof historyPlaySchema>;

export const showHiddenSchema = z.object({
  hidden_at: z.iso.datetime(),
  show: showSchema,
  type: z.literal('show'),
});
export type ShowHidden = z.infer<typeof showHiddenSchema>;

export const episodeAiringSchema = z.object({
  episode: episodeSchema,
  first_aired: z.string(),
  show: showSchema,
});
export type EpisodeAiring = z.infer<typeof episodeAiringSchema>;

export const showWatchedSchema = z.object({
  last_updated_at: z.iso.datetime().nullable(),
  last_watched_at: z.iso.datetime().nullable(),
  plays: z.number(),
  reset_at: z.iso.datetime().nullable(),
  seasons: z.array(seasonWatchedSchema).optional(),
  show: showSchema,
});
export type ShowWatched = z.infer<typeof showWatchedSchema>;
