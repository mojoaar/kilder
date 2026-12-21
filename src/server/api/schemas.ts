import { z } from 'zod';

export const displayModeSchema = z.enum(['headline', 'teaser']);

export const itemSchema = z.object({
  id: z.string().describe('Stable item id.'),
  sourceId: z.string().describe('Internal source id.'),
  sourceKey: z.string().describe('Stable source key usable as the `source` filter.'),
  sourceName: z.string().describe('Human-readable publisher name.'),
  title: z.string().describe('Headline.'),
  url: z.string().describe('Original article URL.'),
  section: z.string().nullable().describe('Publisher section or category, if known.'),
  publishedAt: z.string().nullable().describe('Publisher publication time (ISO 8601 UTC), if known.'),
  teaser: z.string().nullable().describe('Plain-text article description/summary; null if none was found.'),
  imageUrl: z.string().nullable().describe('Absolute URL of the 640px WebP thumbnail; null if none.'),
  firstSeenAt: z.string().describe('When Kilder first scraped the item (ISO 8601 UTC).'),
  displayMode: displayModeSchema.describe('Your card preference for this source (headline or teaser).'),
  tags: z.array(z.string()).describe('Tags you assigned to this source subscription.'),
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
  tags: z.array(z.string()),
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
  tag: z.string().max(50).optional(),
  order: z.enum(['asc', 'desc']).optional(),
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
  tags: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
});

export const putSubscriptionResponseSchema = z.object({
  sourceKey: z.string(),
  displayMode: displayModeSchema,
  tags: z.array(z.string()),
});

export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});
