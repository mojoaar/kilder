import { describe, expect, it } from 'vitest';
import { highlightCode, isSupportedLanguage } from './highlight';

describe('highlightCode', () => {
  it('returns token spans for bash and json', async () => {
    const bash = await highlightCode('curl -H "Authorization: Bearer x" "$APP_URL/api"', 'bash');
    expect(bash).toContain('<span');
    expect(bash).toContain('--shiki-dark');
    const json = await highlightCode('{"key": true}', 'json');
    expect(json).toContain('<span');
  });

  it('escapes HTML in code input', async () => {
    const html = await highlightCode('echo "<script>alert(1)</script>"', 'bash');
    expect(html).not.toContain('<script>');
    expect(html).toContain('alert(1)');
  });

  it('returns null for unsupported languages', async () => {
    expect(await highlightCode('x', 'unknown')).toBeNull();
    expect(await highlightCode('x', undefined)).toBeNull();
    expect(isSupportedLanguage('text')).toBe(true);
  });
});
