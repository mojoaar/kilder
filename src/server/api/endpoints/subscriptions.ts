import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/server/db';
import { sources } from '@/server/db/schema';
import {
  getSubscription,
  listSubscriptions,
  removeSubscription,
  upsertSubscription,
} from '@/server/subscriptions/service';
import { parseTags } from '@/lib/tags';
import { defineRoute } from '../handler';
import { ApiError } from '../http';
import {
  putSubscriptionResponseSchema,
  putSubscriptionSchema,
  subscriptionSchema,
} from '../schemas';

export const getSubscriptions = defineRoute({
  method: 'GET',
  path: '/api/v1/subscriptions',
  summary: 'List the caller subscriptions',
  scope: 'read:me',
  output: z.object({ data: z.array(subscriptionSchema) }),
  handler: async ({ identity }) => {
    const rows = await listSubscriptions(identity.userId);
    return {
      data: rows.map((row) => ({
        sourceKey: row.sourceKey,
        sourceName: row.sourceName,
        displayMode: row.displayMode,
        tags: row.tags,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  },
});

async function findSourceByKey(key: string) {
  const [source] = await db.select().from(sources).where(eq(sources.key, key)).limit(1);
  if (!source) throw new ApiError(404, 'not_found', 'Source not found');
  return source;
}

export const putSubscription = defineRoute({
  method: 'PUT',
  path: '/api/v1/subscriptions/[sourceKey]',
  summary: 'Subscribe to a source or change its display mode',
  scope: 'write:subscriptions',
  input: putSubscriptionSchema,
  output: putSubscriptionResponseSchema,
  handler: async ({ identity, input, params }) => {
    const source = await findSourceByKey(params.sourceKey!);
    const tags = input.tags ? parseTags(input.tags.join(',')) : undefined;
    await upsertSubscription(identity.userId, source.id, input.displayMode, tags);
    const sub = await getSubscription(identity.userId, source.id);
    return {
      sourceKey: source.key,
      displayMode: sub?.displayMode ?? input.displayMode ?? 'teaser',
      tags: sub?.tags ?? [],
    };
  },
});

export const deleteSubscription = defineRoute({
  method: 'DELETE',
  path: '/api/v1/subscriptions/[sourceKey]',
  summary: 'Unsubscribe from a source',
  scope: 'write:subscriptions',
  handler: async ({ identity, params }) => {
    const source = await findSourceByKey(params.sourceKey!);
    await removeSubscription(identity.userId, source.id);
  },
});
