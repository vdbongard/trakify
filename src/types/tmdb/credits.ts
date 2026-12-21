import * as z from '@shared/zod';

export const crewSchema = z.object({
  adult: z.boolean().optional(),
  credit_id: z.string(),
  department: z.string(),
  gender: z.number().optional(),
  id: z.number().optional(),
  job: z.string(),
  known_for_department: z.string().optional(),
  name: z.string().optional(),
  original_name: z.string().optional(),
  popularity: z.number().optional(),
  profile_path: z.string().nullable().optional(),
});
export type Crew = z.infer<typeof crewSchema>;

export const guestStarSchema = z.object({
  id: z.number(),
  name: z.string(),
  credit_id: z.string(),
  character: z.string(),
  order: z.number(),
  profile_path: z.string().nullable(),
});
export type GuestStar = z.infer<typeof guestStarSchema>;

export const createdBySchema = z.object({
  credit_id: z.string(),
  gender: z.number().optional(),
  id: z.number(),
  name: z.string(),
  profile_path: z.string().nullable(),
});
export type CreatedBy = z.infer<typeof createdBySchema>;

export const roleSchema = z.object({
  credit_id: z.string(),
  character: z.string(),
  episode_count: z.number(),
});

export const castSchema = z.object({
  adult: z.boolean(),
  gender: z.number(),
  id: z.number(),
  known_for_department: z.string(),
  name: z.string(),
  original_name: z.string(),
  popularity: z.number(),
  profile_path: z.string().nullable(),
  roles: z.array(roleSchema),
  total_episode_count: z.number(),
  order: z.number(),
});
export type Cast = z.infer<typeof castSchema>;

export const jobSchema = z.object({
  credit_id: z.string(),
  job: z.string(),
  episode_count: z.number(),
});

export const crew2Schema = z.object({
  adult: z.boolean(),
  gender: z.number(),
  id: z.number(),
  known_for_department: z.string(),
  name: z.string(),
  original_name: z.string(),
  popularity: z.number(),
  profile_path: z.string().nullable(),
  jobs: z.array(jobSchema),
  department: z.string(),
  total_episode_count: z.number(),
});
