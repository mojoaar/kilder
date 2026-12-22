import { eq } from 'drizzle-orm';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { APP_VERSION } from '@/lib/version';
import { ApiError, authenticateApi, errorResponse, type ApiContext } from '@/server/api/http';
import type { Scope } from '@/server/api/token';
import { db } from '@/server/db';
import { sources } from '@/server/db/schema';
import { getItem, listItems } from '@/server/items/service';
import { parseTags } from '@/lib/tags';
import { logger } from '../logger';
import { getSettings } from '@/server/settings/service';
import { isSourceStale } from '@/server/sources/health';
import { listSources } from '@/server/sources/service';
import {
  getSubscription,
  listSubscriptions,
  removeSubscription,
  upsertSubscription,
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

async function findSource(key: string) {
  const [source] = await db.select().from(sources).where(eq(sources.key, key)).limit(1);
  return source ?? null;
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
        const source = await findSource(sourceKey);
        if (!source) return toolError('not_found: Source not found');
        const normalized = tags ? parseTags(tags.join(',')) : undefined;
        await upsertSubscription(auth.userId, source.id, displayMode, normalized);
        const sub = await getSubscription(auth.userId, source.id);
        return ok({
          sourceKey: source.key,
          displayMode: sub?.displayMode ?? displayMode ?? 'teaser',
          tags: sub?.tags ?? [],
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
        const source = await findSource(sourceKey);
        const removed = source ? await removeSubscription(auth.userId, source.id) : false;
        return ok({ removed });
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
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async ({ source, tag, order, since, q, cursor, limit }) => {
      try {
        requireScope(auth, 'read:items');
        const result = await listItems({
          userId: auth.userId,
          sourceKey: source,
          tag,
          order,
          since: since ? new Date(since) : undefined,
          q,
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

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
