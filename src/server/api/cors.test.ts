import { describe, expect, it } from 'vitest';
import { DELETE as mcpDelete, GET as mcpGet } from '@/app/api/mcp/route';
import { corsHeaders, parseCorsOrigins, preflight, withCors } from './cors';

describe('CORS helpers', () => {
  it('parses valid comma-separated origins and ignores junk', () => {
    expect(parseCorsOrigins('https://app.example, http://localhost:3001/, not-a-url, javascript:alert(1)')).toEqual([
      'https://app.example',
      'http://localhost:3001',
    ]);
    expect(parseCorsOrigins(undefined)).toEqual([]);
  });

  it('only allows listed origins', () => {
    const allowed = ['https://app.example'];
    const req = (origin?: string) =>
      new Request('https://kilder.example/api/v1/me', { headers: origin ? { origin } : {} });
    expect(corsHeaders(req('https://app.example'), allowed)['Access-Control-Allow-Origin']).toBe('https://app.example');
    expect(corsHeaders(req('https://evil.example'), allowed)).toEqual({});
    expect(corsHeaders(req(), allowed)).toEqual({});
  });

  it('merges headers into responses and answers preflight', async () => {
    process.env.CORS_ORIGINS = 'https://app.example';
    try {
      const request = new Request('https://kilder.example/api/v1/me', {
        method: 'OPTIONS',
        headers: { origin: 'https://app.example' },
      });
      const pre = preflight(request);
      expect(pre.status).toBe(204);
      expect(pre.headers.get('access-control-allow-origin')).toBe('https://app.example');
      expect(pre.headers.get('access-control-allow-methods')).toContain('POST');
      const wrapped = withCors(request, Response.json({ ok: true }, { status: 400 }));
      expect(wrapped.status).toBe(400);
      expect(wrapped.headers.get('access-control-allow-origin')).toBe('https://app.example');
      expect(await wrapped.json()).toEqual({ ok: true });

      const mcpGetRes = await mcpGet(
        new Request('https://kilder.example/api/mcp', {
          method: 'GET',
          headers: { origin: 'https://app.example' },
        }),
      );
      expect(mcpGetRes.status).toBe(405);
      expect(mcpGetRes.headers.get('access-control-allow-origin')).toBe('https://app.example');

      const mcpDelRes = await mcpDelete(
        new Request('https://kilder.example/api/mcp', {
          method: 'DELETE',
          headers: { origin: 'https://app.example' },
        }),
      );
      expect(mcpDelRes.status).toBe(405);
      expect(mcpDelRes.headers.get('access-control-allow-origin')).toBe('https://app.example');
    } finally {
      delete process.env.CORS_ORIGINS;
    }
  });
});
