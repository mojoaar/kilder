import { z } from 'zod';

export const displayModeSchema = z.enum(['headline', 'teaser']);

export const itemSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  sourceKey: z.string(),
  sourceName: z.string(),
  title: z.string(),
  url: z.string(),
  section: z.string().nullable(),
  publishedAt: z.string().nullable(),
  teaser: z.string().nullable(),
  imageUrl: z.string().nullable(),
  firstSeenAt: z.string(),
  displayMode: displayModeSchema,
});

export const sourceSchema = z.object({
  key: z.string(),
  name: z.string(),
  url: z.string(),
  enabled: z.boolean(),
  stale: z.boolean(),
});

export const subscriptionSchema = z.object({
  sourceKey: z.string(),
  sourceName: z.string(),
  displayMode: displayModeSchema,
  createdAt: z.string(),
});

export const meSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.string(),
  locale: z.string(),
});

export const itemsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().optional(),
  since: z.iso.datetime().optional(),
  source: z.string().optional(),
  q: z.string().max(100).optional(),
});

export const itemsResponseSchema = z.object({
  data: z.array(itemSchema),
  page: z.object({
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
  }),
});

export const putSubscriptionSchema = z.object({
  displayMode: displayModeSchema.optional(),
});

export const putSubscriptionResponseSchema = z.object({
  sourceKey: z.string(),
  displayMode: displayModeSchema,
});

export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});
