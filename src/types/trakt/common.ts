import * as z from '@core/http/zod';

export const idsSchema = z.object({
  imdb: z.string().nullable().optional(),
  slug: z.string(),
  tmdb: z.number().nullable().optional(),
  trakt: z.number(),
  tvdb: z.number().nullable().optional(),
  tvrage: z.number().nullable().optional(),
  plex: z
    .object({
      guid: z.string().nullable().optional(),
      slug: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});
export type Ids = z.infer<typeof idsSchema>;

export const translationSchema = z
  .object({
    title: z.string().nullable().optional(),
    overview: z.string().nullable().optional(),
    language: z.string().optional(),
    country: z.string().nullable().optional(),
  })
  .optional();
export type Translation = z.infer<typeof translationSchema>;

export type Period = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'all';
