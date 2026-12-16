import * as z from '@shared/zod';

export const headerQueryParamSchema = z.object({
  slug: z.string().optional(),
});

export type HeaderQueryParams = z.infer<typeof headerQueryParamSchema>;
