import * as z from '@shared/zod';
import { crewSchema, guestStarSchema } from '@type/tmdb/credits';

export const tmdbEpisodeSchema = z.object({
  air_date: z.string().nullable(),
  crew: z.array(crewSchema).optional(),
  episode_number: z.number(),
  guest_stars: z.array(guestStarSchema).optional(),
  id: z.number(),
  name: z.string(),
  overview: z.string().optional(),
  production_code: z.string().optional(),
  runtime: z.number().nullable().optional(),
  season_number: z.number(),
  still_path: z.string().nullable().optional(),
  vote_average: z.number().optional(),
  vote_count: z.number().optional(),
});
export type TmdbEpisode = z.infer<typeof tmdbEpisodeSchema>;

export const tmdbSeasonSchema = z.object({
  air_date: z.string().nullable().optional(),
  episodes: z.array(tmdbEpisodeSchema),
  name: z.string(),
  overview: z.string().optional(),
  id: z.number(),
  _id: z.string().optional(),
  poster_path: z.string().nullable(),
  season_number: z.number().optional(),
});
export type TmdbSeason = z.infer<typeof tmdbSeasonSchema>;
