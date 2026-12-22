import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { items, sources, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { resetRateLimits } from '@/server/api/rate-limit';
import { createApiToken, type Scope } from '@/server/api/token';
import { handleMcpRequest } from './server';

const ALL_SCOPES: Scope[] = ['read:me', 'read:sources', 'read:items', 'write:subscriptions'];

type JsonRpcResponse = {
  result?: {
    serverInfo?: { name: string };
    tools?: { name: string }[];
    content?: { type: string; text: string }[];
    isError?: boolean;
  };
  error?: unknown;
};

async function mcpRequest(token: string | null, method: string, params: Record<string, unknown> = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await handleMcpRequest(
    new Request('http://localhost/api/mcp', {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }),
  );
  const contentType = res.headers.get('content-type') ?? '';
  let body: JsonRpcResponse;
  if (contentType.includes('text/event-stream')) {
    const text = await res.text();
    const dataLines = text
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());
    body = JSON.parse(dataLines[dataLines.length - 1]!) as JsonRpcResponse;
  } else {
    body = (await res.json()) as JsonRpcResponse;
  }
  return { status: res.status, body };
}

function toolCall(token: string, name: string, args: Record<string, unknown> = {}) {
  return mcpRequest(token, 'tools/call', { name, arguments: args });
}

function toolJson(body: JsonRpcResponse): unknown {
  const content = body.result?.content ?? [];
  expect(body.result?.isError).not.toBe(true);
  return JSON.parse(content[0]!.text);
}

describe('MCP server', () => {
  let drId: string;
  let tv2Id: string;
  let drItemId: string;
  let tv2ItemId: string;
  let token: string;
  let readOnlyToken: string;

  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    await resetRateLimits();
    await db.insert(user).values({ id: 'user-1', name: 'Test', email: 'mcp@example.test' });
    const [dr, tv2] = await db
      .insert(sources)
      .values([
        { key: 'dr', name: 'DR', url: 'https://dr.dk' },
        { key: 'tv2', name: 'TV2', url: 'https://tv2.dk' },
      ])
      .returning();
    drId = dr!.id;
    tv2Id = tv2!.id;
    const rows = await db
      .insert(items)
      .values([
        { sourceId: drId, title: 'DR story', url: 'https://dr.dk/1', canonicalUrl: 'https://dr.dk/1', firstSeenAt: new Date('2026-12-20T10:00:00Z') },
        { sourceId: tv2Id, title: 'TV2 story', url: 'https://tv2.dk/1', canonicalUrl: 'https://tv2.dk/1', firstSeenAt: new Date('2026-12-20T11:00:00Z') },
      ])
      .returning();
    drItemId = rows[0]!.id;
    tv2ItemId = rows[1]!.id;
    token = (await createApiToken('user-1', 'Full', ALL_SCOPES)).raw;
    readOnlyToken = (await createApiToken('user-1', 'Read', ['read:me', 'read:items'])).raw;
  });
  afterAll(async () => {
    await closeDb();
  });

  it('rejects requests without a token', async () => {
    const res = await mcpRequest(null, 'tools/list');
    expect(res.status).toBe(401);
  });

  it('initializes and lists the seven tools', async () => {
    const init = await mcpRequest(token, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' },
    });
    expect(init.status).toBe(200);
    expect(init.body.result?.serverInfo?.name).toBe('kilder');

    const list = await mcpRequest(token, 'tools/list');
    expect(list.body.result?.tools?.map((t) => t.name).sort()).toEqual([
      'get_item',
      'list_items',
      'list_sources',
      'list_subscriptions',
      'set_item_state',
      'subscribe_source',
      'unsubscribe_source',
    ]);
  });

  it('lists sources and manages subscriptions', async () => {
    const listSources = toolJson((await toolCall(token, 'list_sources')).body) as {
      data: { key: string; enabled: boolean; stale: boolean }[];
    };
    expect(listSources.data.map((s) => s.key).sort()).toEqual(['dr', 'tv2']);

    const sub = toolJson((await toolCall(token, 'subscribe_source', { sourceKey: 'dr', displayMode: 'teaser', tags: ['news'] })).body);
    expect(sub).toEqual({ sourceKey: 'dr', displayMode: 'teaser', tags: ['news'] });

    const subs = toolJson((await toolCall(token, 'list_subscriptions')).body) as {
      data: { sourceKey: string; displayMode: string }[];
    };
    expect(subs.data).toEqual([
      expect.objectContaining({ sourceKey: 'dr', displayMode: 'teaser', tags: ['news'] }),
    ]);

    const removed = toolJson((await toolCall(token, 'unsubscribe_source', { sourceKey: 'dr' })).body);
    expect(removed).toEqual({ removed: true });
    const after = toolJson((await toolCall(token, 'list_subscriptions')).body) as { data: unknown[] };
    expect(after.data).toEqual([]);
  });

  it('returns a tool error when the token lacks the required scope', async () => {
    const res = await toolCall(readOnlyToken, 'subscribe_source', { sourceKey: 'dr' });
    expect(res.body.result?.isError).toBe(true);
    expect(res.body.result?.content?.[0]?.text).toContain('insufficient_scope');
  });

  it('lists only subscribed items and hides unsubscribed items', async () => {
    await toolCall(token, 'subscribe_source', { sourceKey: 'dr' });

    const list = toolJson((await toolCall(token, 'list_items')).body) as {
      data: { id: string }[];
      page: { nextCursor: string | null; hasMore: boolean };
    };
    expect(list.data.map((i) => i.id)).toEqual([drItemId]);
    expect(list.page).toEqual({ nextCursor: null, hasMore: false });

    const hidden = await toolCall(token, 'get_item', { id: tv2ItemId });
    expect(hidden.body.result?.isError).toBe(true);
    expect(hidden.body.result?.content?.[0]?.text).toContain('not_found');

    const visible = toolJson((await toolCall(token, 'get_item', { id: drItemId })).body) as { title: string };
    expect(visible.title).toBe('DR story');

    const state = toolJson((await toolCall(token, 'set_item_state', { id: drItemId, saved: true, read: true })).body);
    expect(state).toEqual({ itemId: drItemId, saved: true, read: true });

    const savedOnly = toolJson((await toolCall(token, 'list_items', { saved: true })).body) as {
      data: { id: string; saved: boolean; read: boolean }[];
    };
    expect(savedOnly.data).toEqual([expect.objectContaining({ id: drItemId, saved: true, read: true })]);
  });
});
