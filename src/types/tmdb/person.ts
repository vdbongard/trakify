import * as z from '@core/http/zod';

export const tmdbPersonExternalIdsSchema = z.object({
  imdb_id: z.string().nullable().optional(),
  twitter_id: z.string().nullable().optional(),
  instagram_id: z.string().nullable().optional(),
  facebook_id: z.string().nullable().optional(),
});
export type TmdbPersonExternalIds = z.infer<typeof tmdbPersonExternalIdsSchema>;

export const tmdbPersonSchema = z.object({
  id: z.number(),
  name: z.string(),
  biography: z.string().nullable().optional(),
  birthday: z.string().nullable().optional(),
  deathday: z.string().nullable().optional(),
  place_of_birth: z.string().nullable().optional(),
  known_for_department: z.string().nullable().optional(),
  homepage: z.string().nullable().optional(),
  profile_path: z.string().nullable().optional(),
  external_ids: tmdbPersonExternalIdsSchema.nullable().optional(),
});
export type TmdbPerson = z.infer<typeof tmdbPersonSchema>;
