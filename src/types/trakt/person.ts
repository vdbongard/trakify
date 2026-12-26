import * as z from '@shared/zod';
import { showSchema } from '@type/trakt/show';

export const personIdsSchema = z.object({
  trakt: z.number(),
  slug: z.string(),
  imdb: z.string().nullable().optional(),
  tmdb: z.number().nullable().optional(),
});
export type PersonIds = z.infer<typeof personIdsSchema>;

export const personSchema = z.object({
  name: z.string(),
  ids: personIdsSchema,
});
export type Person = z.infer<typeof personSchema>;

export const personSocialIdsSchema = z.object({
  twitter: z.string().nullable().optional(),
  facebook: z.string().nullable().optional(),
  instagram: z.string().nullable().optional(),
  wikipedia: z.string().nullable().optional(),
});
export type PersonSocialIds = z.infer<typeof personSocialIdsSchema>;

export const personFullSchema = personSchema.extend({
  biography: z.string().nullable().optional(),
  birthday: z.string().nullable().optional(),
  death: z.string().nullable().optional(),
  birthplace: z.string().nullable().optional(),
  height: z.number().nullable().optional(),
  homepage: z.string().nullable().optional(),
  known_for_department: z.string().nullable().optional(),
  social_ids: personSocialIdsSchema.nullable().optional(),
});
export type PersonFull = z.infer<typeof personFullSchema>;

export const personShowCastCreditSchema = z.object({
  character: z.string().nullable().optional(),
  characters: z.array(z.string()).nullable().optional(),
  episode_count: z.number().nullable().optional(),
  series_regular: z.boolean().nullable().optional(),
  show: showSchema,
});
export type PersonShowCastCredit = z.infer<typeof personShowCastCreditSchema>;

export const personShowCrewCreditSchema = z.object({
  job: z.string().nullable().optional(),
  jobs: z.array(z.string()).nullable().optional(),
  episode_count: z.number().nullable().optional(),
  show: showSchema,
});
export type PersonShowCrewCredit = z.infer<typeof personShowCrewCreditSchema>;

export const personShowCreditsSchema = z.object({
  cast: z.array(personShowCastCreditSchema).nullable().optional(),
  crew: z.record(z.string(), z.array(personShowCrewCreditSchema)).nullable().optional(),
});
export type PersonShowCredits = z.infer<typeof personShowCreditsSchema>;

export const traktPersonSearchResultSchema = z.object({
  type: z.literal('person'),
  person: personSchema,
});
export type TraktPersonSearchResult = z.infer<typeof traktPersonSearchResultSchema>;
