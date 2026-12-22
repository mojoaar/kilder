import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { APP_VERSION } from '@/lib/version';
import { ApiError, authenticateApi, errorResponse, type ApiContext } from '@/server/api/http';
import type { Scope } from '@/server/api/token';
import { getItem, listItems } from '@/server/items/service';
import { setItemState } from '@/server/items/state';
import { logger } from '../logger';
import { getSettings } from '@/server/settings/service';
import { isSourceStale } from '@/server/sources/health';
import { listSources } from '@/server/sources/service';
import {
  listSubscriptions,
  subscribeUserBySourceKey,
  unsubscribeUserBySourceKey,
} from '@/server/subscriptions/service';

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

function ok(data: unknown): ToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

function toolError(message: string): ToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

function failure(error: unknown): ToolResult {
  if (error instanceof ApiError) return toolError(`${error.code}: ${error.message}`);
  logger.error({ err: error }, 'MCP tool error');
  return toolError('internal_error: Something went wrong');
}

function requireScope(auth: ApiContext, scope: Scope): void {
  if (!auth.scopes.includes(scope)) {
    throw new ApiError(403, 'insufficient_scope', `Token lacks the ${scope} scope`);
  }
}

export async function handleMcpRequest(request: Request): Promise<Response> {
  let auth: ApiContext;
  try {
    auth = await authenticateApi(request);
  } catch (error) {
    return errorResponse(error);
  }

  const server = new McpServer({ name: 'kilder', version: APP_VERSION });

  server.registerTool(
    'list_sources',
    { description: 'List all news sources available in Kilder with enabled and stale flags.' },
    async () => {
      try {
        requireScope(auth, 'read:sources');
        const [rows, settings] = await Promise.all([listSources(), getSettings()]);
        const now = new Date();
        return ok({
          data: rows.map((source) => ({
            key: source.key,
            name: source.name,
            url: source.url,
            enabled: source.enabled,
            stale: source.enabled && isSourceStale(source, settings.scrapeIntervalMinutes, now),
          })),
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    'list_subscriptions',
    { description: 'List the sources the caller subscribes to.' },
    async () => {
      try {
        requireScope(auth, 'read:me');
        const rows = await listSubscriptions(auth.userId);
        return ok({
          data: rows.map((row) => ({
            sourceKey: row.sourceKey,
            sourceName: row.sourceName,
            displayMode: row.displayMode,
            tags: row.tags,
            createdAt: row.createdAt.toISOString(),
          })),
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    'subscribe_source',
    {
      description: 'Subscribe to a source, optionally choosing headline or teaser display mode.',
      inputSchema: {
        sourceKey: z.string(),
        displayMode: z.enum(['headline', 'teaser']).optional(),
        tags: z.array(z.string()).max(8).optional(),
      },
    },
    async ({ sourceKey, displayMode, tags }) => {
      try {
        requireScope(auth, 'write:subscriptions');
        const result = await subscribeUserBySourceKey(auth.userId, sourceKey, displayMode, tags);
        if ('error' in result) {
          return result.error === 'source_disabled'
            ? toolError('source_disabled: Source is disabled')
            : toolError('not_found: Source not found');
        }
        return ok({
          sourceKey: result.sourceKey,
          displayMode: result.displayMode,
          tags: result.tags,
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    'unsubscribe_source',
    {
      description: 'Unsubscribe from a source.',
      inputSchema: { sourceKey: z.string() },
    },
    async ({ sourceKey }) => {
      try {
        requireScope(auth, 'write:subscriptions');
        const result = await unsubscribeUserBySourceKey(auth.userId, sourceKey);
        return ok({ removed: 'error' in result ? false : result.removed });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    'list_items',
    {
      description: 'List items from subscribed sources, newest first, with cursor pagination.',
      inputSchema: {
        source: z.string().optional(),
        tag: z.string().max(50).optional(),
        order: z.enum(['asc', 'desc', 'relevance']).optional(),
        since: z.iso.datetime().optional(),
        q: z.string().max(100).optional(),
        saved: z.boolean().optional(),
        unread: z.boolean().optional(),
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async ({ source, tag, order, since, q, saved, unread, cursor, limit }) => {
      try {
        requireScope(auth, 'read:items');
        const result = await listItems({
          userId: auth.userId,
          sourceKey: source,
          tag,
          order,
          since: since ? new Date(since) : undefined,
          q,
          savedOnly: saved,
          unreadOnly: unread,
          cursor,
          limit,
        });
        return ok({
          data: result.data,
          page: { nextCursor: result.nextCursor, hasMore: result.nextCursor !== null },
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    'get_item',
    {
      description: 'Get a single item by id.',
      inputSchema: { id: z.string() },
    },
    async ({ id }) => {
      try {
        requireScope(auth, 'read:items');
        const item = await getItem(auth.userId, id);
        if (!item) return toolError('not_found: Item not found');
        return ok(item);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    'set_item_state',
    {
      description: 'Bookmark/unbookmark an item or mark it read/unread.',
      inputSchema: {
        id: z.string(),
        saved: z.boolean().optional(),
        read: z.boolean().optional(),
      },
    },
    async ({ id, saved, read }) => {
      try {
        requireScope(auth, 'write:subscriptions');
        const res = await setItemState(auth.userId, id, { saved, read });
        if ('error' in res) return toolError('not_found: Item not found');
        return ok({ itemId: id, saved: res.saved, read: res.read });
      } catch (error) {
        return failure(error);
      }
    },
  );

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
