import { describe, expect, it } from 'vitest';
import { ALL_ROUTES } from './routes';
import { buildOpenApiDocument } from './openapi';

describe('openapi document', () => {
  it('documents every route with OpenAPI 3.1.0 and bearer auth', async () => {
    const doc = (await buildOpenApiDocument()) as {
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, Record<string, unknown>>;
      components: { securitySchemes: Record<string, { type: string; scheme: string }> };
    };
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.info.title).toContain('Kilder');
    expect(doc.info.version).toBeTruthy();
    expect(doc.components.securitySchemes.bearerAuth).toEqual({ type: 'http', scheme: 'bearer' });

    for (const route of ALL_ROUTES) {
      const path = route.metadata.path.replace(/\[([^\]]+)\]/g, '{$1}');
      const operation = doc.paths[path]?.[route.metadata.method.toLowerCase()] as
        | { summary?: string; security?: unknown; responses?: Record<string, unknown> }
        | undefined;
      expect(operation, `${route.metadata.method} ${path}`).toBeDefined();
      expect(operation!.summary).toBe(route.metadata.summary);
      expect(operation!.security).toEqual([{ bearerAuth: [] }]);
      expect(operation!.responses).toBeTruthy();
    }
    expect(JSON.parse(JSON.stringify(doc))).toEqual(doc);
  });

  it('documents query parameters for items', async () => {
    const doc = (await buildOpenApiDocument()) as {
      paths: Record<string, { get: { parameters?: { name: string; in: string }[] } }>;
    };
    const params = doc.paths['/api/v1/items']!.get.parameters ?? [];
    expect(params.map((p) => p.name).sort()).toEqual([
      'cursor',
      'limit',
      'order',
      'q',
      'saved',
      'since',
      'source',
      'tag',
      'unread',
    ]);
    expect(params.every((p) => p.in === 'query')).toBe(true);
    expect(JSON.stringify(doc)).toContain('"examples":["Danish climate news"]');
  });
});
