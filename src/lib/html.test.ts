import { describe, expect, it } from 'vitest';
import { escapeHtml } from './html';

describe('escapeHtml', () => {
  it('escapes HTML special characters including quotes', () => {
    expect(escapeHtml(`<a href="x" data-q='y'>a & b</a>`)).toBe(
      '&lt;a href=&quot;x&quot; data-q=&#39;y&#39;&gt;a &amp; b&lt;/a&gt;',
    );
  });

  it('leaves safe text untouched', () => {
    expect(escapeHtml('Plain text 123')).toBe('Plain text 123');
  });
});
