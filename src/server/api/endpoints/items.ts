import { getItem, listItems } from '@/server/items/service';
import { defineRoute } from '../handler';
import { ApiError } from '../http';
import { itemSchema, itemsQuerySchema, itemsResponseSchema } from '../schemas';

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
