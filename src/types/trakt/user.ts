import * as z from '@shared/zod';
import { idsSchema } from '@type/trakt/common';

export const lastActivitySchema = z.object({
  all: z.string(),
  movies: z.object({
    watched_at: z.iso.datetime(),
    collected_at: z.iso.datetime(),
    rated_at: z.iso.datetime(),
    watchlisted_at: z.iso.datetime(),
    recommendations_at: z.iso.datetime(),
    commented_at: z.iso.datetime(),
    paused_at: z.iso.datetime(),
    hidden_at: z.iso.datetime(),
  }),
  episodes: z.object({
    watched_at: z.iso.datetime(),
    collected_at: z.iso.datetime(),
    rated_at: z.iso.datetime(),
    watchlisted_at: z.iso.datetime(),
    commented_at: z.iso.datetime(),
    paused_at: z.iso.datetime(),
  }),
  shows: z.object({
    rated_at: z.iso.datetime(),
    watchlisted_at: z.iso.datetime(),
    recommendations_at: z.iso.datetime(),
    commented_at: z.iso.datetime(),
    hidden_at: z.iso.datetime(),
  }),
  comments: z.object({
    liked_at: z.iso.datetime(),
    blocked_at: z.iso.datetime(),
  }),
  lists: z.object({
    liked_at: z.iso.datetime(),
    updated_at: z.iso.datetime(),
    commented_at: z.iso.datetime(),
  }),
  watchlist: z.object({
    updated_at: z.iso.datetime(),
  }),
  recommendations: z.object({
    updated_at: z.iso.datetime(),
  }),
  account: z.object({
    settings_at: z.iso.datetime(),
    followed_at: z.iso.datetime(),
    following_at: z.iso.datetime(),
    pending_at: z.iso.datetime(),
    requested_at: z.iso.datetime(),
  }),
  collaborations: z.object({
    updated_at: z.iso.datetime(),
  }),
  saved_filters: z.object({
    updated_at: z.iso.datetime(),
  }),
  seasons: z.object({
    rated_at: z.iso.datetime(),
    watchlisted_at: z.iso.datetime(),
    commented_at: z.iso.datetime(),
    hidden_at: z.iso.datetime(),
  }),
});
export type LastActivity = z.infer<typeof lastActivitySchema>;

export const userIdsSchema = idsSchema.pick({ slug: true });
export type UserIds = z.infer<typeof userIdsSchema>;

export const userSchema = z.object({
  ids: userIdsSchema,
  name: z.string(),
  private: z.boolean(),
  username: z.string(),
  vip: z.boolean(),
  vip_ep: z.boolean(),
});
export type User = z.infer<typeof userSchema>;

export const statsSchema = z.object({
  movies: z.object({
    plays: z.number(),
    watched: z.number(),
    minutes: z.number(),
    collected: z.number(),
    ratings: z.number(),
    comments: z.number(),
  }),
  shows: z.object({
    watched: z.number(),
    collected: z.number(),
    ratings: z.number(),
    comments: z.number(),
  }),
  seasons: z.object({
    ratings: z.number(),
    comments: z.number(),
  }),
  episodes: z.object({
    plays: z.number(),
    watched: z.number(),
    minutes: z.number(),
    collected: z.number(),
    ratings: z.number(),
    comments: z.number(),
  }),
  network: z.object({
    friends: z.number(),
    followers: z.number(),
    following: z.number(),
  }),
  ratings: z.object({
    total: z.number(),
    distribution: z.object({
      1: z.number(),
      2: z.number(),
      3: z.number(),
      4: z.number(),
      5: z.number(),
      6: z.number(),
      7: z.number(),
      8: z.number(),
      9: z.number(),
      10: z.number(),
    }),
  }),
});
export type Stats = z.infer<typeof statsSchema>;
