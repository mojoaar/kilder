import { z } from 'zod';
import {
  listSubscriptions,
  subscribeUserBySourceKey,
  unsubscribeUserBySourceKey,
} from '@/server/subscriptions/service';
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

export const putSubscription = defineRoute({
  method: 'PUT',
  path: '/api/v1/subscriptions/[sourceKey]',
  summary: 'Subscribe to a source or change its display mode',
  scope: 'write:subscriptions',
  input: putSubscriptionSchema,
  output: putSubscriptionResponseSchema,
  handler: async ({ identity, input, params }) => {
    const result = await subscribeUserBySourceKey(
      identity.userId,
      params.sourceKey!,
      input.displayMode,
      input.tags,
    );
    if ('error' in result) {
      if (result.error === 'source_disabled') {
        throw new ApiError(409, 'source_disabled', 'Source is disabled');
      }
      throw new ApiError(404, 'not_found', 'Source not found');
    }
    return {
      sourceKey: result.sourceKey,
      displayMode: result.displayMode,
      tags: result.tags,
    };
  },
});

export const deleteSubscription = defineRoute({
  method: 'DELETE',
  path: '/api/v1/subscriptions/[sourceKey]',
  summary: 'Unsubscribe from a source',
  scope: 'write:subscriptions',
  handler: async ({ identity, params }) => {
    const result = await unsubscribeUserBySourceKey(identity.userId, params.sourceKey!);
    if ('error' in result) throw new ApiError(404, 'not_found', 'Source not found');
  },
});
