import { expect, test, type Page } from '@playwright/test';
import { createVerifiedUser, en } from './helpers';

async function createToken(page: Page, name: string): Promise<string> {
  await page.goto('/settings');
  const section = page.locator('#tokens');
  await section.locator('input[type="checkbox"]').evaluateAll((boxes) => {
    for (const box of boxes) {
      if (!(box as HTMLInputElement).checked) (box as HTMLInputElement).click();
    }
  });
  await section.locator('input:not([type="checkbox"])').first().fill(name);
  await section.getByRole('button', { name: en.settings.tokens.create }).click();
  const raw = (await section.locator('code.break-all').textContent())?.trim() ?? '';
  expect(raw).toMatch(/^kilder_pat_/);
  return raw;
}

test('REST API, OpenAPI, feeds and MCP work with a scoped token', async ({ page, request }) => {
  await createVerifiedUser(page, 'api-mcp');
  const token = await createToken(page, 'API E2E');
  const auth = { Authorization: `Bearer ${token}` };

  const me = await request.get('/api/v1/me', { headers: auth });
  expect(me.status()).toBe(200);
  const meBody = (await me.json()) as { email: string; role: string };
  expect(meBody.role).toBe('user');

  const subscribe = await request.put('/api/v1/subscriptions/dr', {
    headers: auth,
    data: { displayMode: 'teaser' },
  });
  expect(subscribe.status()).toBe(200);

  const items = await request.get('/api/v1/items', { headers: auth });
  expect(items.status()).toBe(200);
  const itemsBody = (await items.json()) as {
    data: { title: string; sourceKey: string }[];
    page: { hasMore: boolean; nextCursor: string | null };
  };
  expect(itemsBody.data.some((item) => item.title === 'DR: First test headline')).toBe(true);
  expect(itemsBody.data.every((item) => item.sourceKey === 'dr')).toBe(true);

  const openapi = await request.get('/api/openapi.json');
  expect(openapi.status()).toBe(200);
  const doc = (await openapi.json()) as { openapi: string; paths: Record<string, unknown> };
  expect(doc.openapi).toBe('3.1.0');
  expect(Object.keys(doc.paths)).toContain('/api/v1/items');

  // Feed from the settings page returns XML with the subscribed item.
  await page.goto('/settings');
  const rssUrl = await page.locator('#feeds input').first().inputValue();
  const feed = await request.get(rssUrl);
  expect(feed.status()).toBe(200);
  const xml = await feed.text();
  expect(xml).toContain('<rss');
  expect(xml).toContain('DR: First test headline');

  // MCP: initialize, list tools, call list_items.
  const mcpHeaders = {
    ...auth,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  const mcp = async (body: unknown) => {
    const response = await request.post('/api/mcp', { headers: mcpHeaders, data: body });
    expect(response.status()).toBe(200);
    const text = await response.text();
    return JSON.parse(text) as { result?: unknown; error?: unknown };
  };
  const init = await mcp({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'e2e', version: '1.0.0' } },
  });
  expect(init.error).toBeUndefined();
  const tools = await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  const toolsResult = tools.result as { tools: { name: string }[] };
  expect(toolsResult.tools.map((tool) => tool.name)).toEqual(
    expect.arrayContaining(['list_sources', 'list_items', 'subscribe_source']),
  );
  const call = await mcp({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'list_items', arguments: { source: 'dr' } },
  });
  const callResult = call.result as { content: { text: string }[] };
  expect(callResult.content[0]!.text).toContain('DR: First test headline');
});
