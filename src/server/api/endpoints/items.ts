import { getItem, listItems } from '@/server/items/service';
import { setItemState } from '@/server/items/state';
import { defineRoute } from '../handler';
import { ApiError } from '../http';
import {
  itemSchema,
  itemsQuerySchema,
  itemsResponseSchema,
  itemStateResponseSchema,
  putItemStateSchema,
} from '../schemas';

export const getItems = defineRoute({
  method: 'GET',
  path: '/api/v1/items',
  summary: 'List items from the caller subscriptions',
  scope: 'read:items',
  input: itemsQuerySchema,
  output: itemsResponseSchema,
  handler: async ({ identity, input }) => {
    if (input.order === 'relevance' && !input.q) {
      throw new ApiError(400, 'invalid_input', 'Relevance order requires q');
    }
    const result = await listItems({
      userId: identity.userId,
      sourceKey: input.source,
      tag: input.tag,
      order: input.order,
      since: input.since ? new Date(input.since) : undefined,
      q: input.q,
      savedOnly: input.saved === 'true',
      unreadOnly: input.unread === 'true',
      cursor: input.cursor,
      limit: input.limit,
      includeTotal: true,
    });
    return {
      data: result.data,
      page: { nextCursor: result.nextCursor, hasMore: result.nextCursor !== null, total: result.total ?? 0 },
    };
  },
});

export const getItemById = defineRoute({
  method: 'GET',
  path: '/api/v1/items/[id]',
  summary: 'Get a single item',
  scope: 'read:items',
  output: itemSchema,
  handler: async ({ identity, params }) => {
    const item = await getItem(identity.userId, params.id!);
    if (!item) throw new ApiError(404, 'not_found', 'Item not found');
    return item;
  },
});

export const putItemState = defineRoute({
  method: 'PUT',
  path: '/api/v1/items/[id]/state',
  summary: 'Update saved bookmark or read state for an item',
  scope: 'write:subscriptions',
  input: putItemStateSchema,
  output: itemStateResponseSchema,
  handler: async ({ identity, params, input }) => {
    const itemId = params.id!;
    const res = await setItemState(identity.userId, itemId, input);
    if ('error' in res) throw new ApiError(404, 'not_found', 'Item not found');
    return { itemId, saved: res.saved, read: res.read };
  },
});
