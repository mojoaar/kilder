import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADAPTERS, getAdapter } from './registry';
import { RSS_SOURCE_ADAPTERS } from './adapters/rss-sources';
import { NEWS_SEARCH_ADAPTERS } from './adapters/news-search-sources';
import { MarkupTooComplexError } from './markup';

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, '__fixtures__', name), 'utf8');

const files: Record<string, string> = {
  bbc: 'bbc.html',
  aljazeera: 'aljazeera.html',
  cnn: 'cnn.html',
  dr: 'dr.html',
  tv2: 'tv2.html',
  apnews: 'ap.xml',
  apdenmark: 'apdenmark.xml',
  apworld: 'apworld.xml',
  apus: 'apus.xml',
  reuters: 'reuters.xml',
  reuterstech: 'reuterstech.xml',
  reutersworld: 'reutersworld.xml',
  reutersworldeurope: 'reutersworldeurope.xml',
  reutersuk: 'reutersuk.xml',
  guardian: 'guardian.xml',
  tv2ostjylland: 'tv2ostjylland.html',
  nrk: 'nrk.xml',
  tv2no: 'tv2no.xml',
  nettavisen: 'nettavisen.html',
  svt: 'svt.xml',
  techcrunch: 'techcrunch.xml',
  techcrunchai: 'techcrunchai.xml',
  thn: 'thn.xml',
  thnvuln: 'thnvuln.xml',
  thnattack: 'thnattack.xml',
  thnthreat: 'thnthreat.xml',
  csnews: 'cs.xml',
  csvuln: 'csvuln.xml',
  csattack: 'csattack.xml',
  csthreats: 'csthreats.xml',
  csbreaches: 'csbreaches.xml',
  wired: 'wired.xml',
  wiredsecurity: 'wiredsecurity.xml',
  arstechnica: 'arstechnica.xml',
  arssecurity: 'arssecurity.xml',
  arsai: 'arsai.xml',
  aftonbladet: 'aftonbladet.xml',
  avisen: 'avisen.xml',
  bbceurope: 'bbceurope.html',
  apai: 'apai.xml',
  bbctopic: 'bbctopic.html',
  uniteai: 'uniteai.html',
  bleepingcve: 'bleepingcve.html',
  cnbc: 'cnbc.xml',
  computerworld: 'computerworld.xml',
  computerworldall: 'computerworld-all.xml',
  radar: 'radar.xml',
  dagensainyheder: 'dagensai_nyheder.xml',
  dagensaidanmark: 'dagensai_danmark.xml',
  videnskab: 'videnskab.html',
  ainews: 'ainews.xml',
  reutersai: 'reutersai.xml',
  drteknologi: 'drteknologi.html',
};

describe('source adapters', () => {
  it('registers fifty-three adapters with unique keys and https listing urls', () => {
    expect(RSS_SOURCE_ADAPTERS).toHaveLength(27);
    expect(NEWS_SEARCH_ADAPTERS).toHaveLength(12);
    expect(ADAPTERS).toHaveLength(53);
    expect(new Set(ADAPTERS.map((a) => a.key)).size).toBe(53);
    for (const adapter of ADAPTERS) {
      expect(adapter.url).toMatch(/^https:\/\//);
      expect(adapter.name.length).toBeGreaterThan(1);
    }
  });

  for (const adapter of ['bbc', 'aljazeera', 'cnn', 'dr', 'tv2', 'apnews', 'apdenmark', 'apworld', 'apus', 'reuters', 'guardian', 'tv2ostjylland', 'nrk', 'tv2no', 'nettavisen', 'svt', 'aftonbladet', 'avisen', 'bbceurope', 'reuterstech', 'reutersworld', 'reutersworldeurope', 'reutersuk', 'techcrunch', 'wired', 'wiredsecurity', 'arstechnica', 'arssecurity', 'arsai', 'cnbc', 'techcrunchai', 'thn', 'thnvuln', 'thnattack', 'thnthreat', 'csnews', 'csvuln', 'csattack', 'csthreats', 'csbreaches', 'bleepingcve', 'computerworld', 'computerworldall', 'drteknologi', 'radar', 'dagensainyheder', 'dagensaidanmark', 'videnskab', 'ainews', 'reutersai', 'apai', 'bbctopic', 'uniteai']) {
    it(`${adapter} parses its fixture into clean items`, () => {
      const a = getAdapter(adapter);
      expect(a).toBeDefined();
      const items = a!.parse(fixture(files[adapter]!));
      expect(items.length).toBeGreaterThanOrEqual(['bleepingcve', 'bbctopic'].includes(adapter) ? 5 : 10);
      for (const item of items) {
        expect(item.title.trim().length).toBeGreaterThanOrEqual(10);
        expect(new URL(item.url, a!.url).protocol).toBe('https:');
      }
    });
  }

  it('parses The Guardian RSS feed into direct links with teasers and images', () => {
    const items = getAdapter('guardian')!.parse(fixture('guardian.xml'));
    expect(items.length).toBeGreaterThanOrEqual(10);
    for (const item of items) {
      expect(item.url).toMatch(/^https:\/\/www\.theguardian\.com\//);
      expect(item.url).not.toContain('news.google.com');
      expect(item.teaser?.length).toBeGreaterThan(10);
      expect(item.imageUrl).toMatch(/^https:\/\/i\.guim\.co\.uk\//);
    }
  });

  it('parses AP News via Bing News into direct links with teasers and images', () => {
    const adapter = getAdapter('apnews')!;
    const items = adapter.parse(fixture('ap.xml'));
    expect(items.length).toBeGreaterThanOrEqual(10);
    expect(adapter.homeUrl).toBe('https://apnews.com/hub/europe');
    for (const item of items) {
      expect(item.url).toMatch(/^https:\/\/apnews\.com\//);
      expect(item.teaser?.length).toBeGreaterThan(10);
      expect(item.imageUrl).toMatch(/^https:\/\/www\.bing\.com\//);
    }
  });

  it('returns an empty list for a page without articles', () => {
    for (const adapter of ADAPTERS) {
      expect(adapter.parse('<html><body>no articles here</body></html>')).toEqual([]);
    }
  });

  it('rejects hostile deeply-nested markup across every adapter before any selector runs', () => {
    // `<div>` nests in both XML and HTML parse modes; `<a>` would be auto-closed by the HTML5 tree builder.
    const deep = '<div>'.repeat(300) + '</div>'.repeat(300);
    for (const adapter of ADAPTERS) {
      expect(() => adapter.parse(deep)).toThrowError(MarkupTooComplexError);
    }
  });

  it('returns undefined for an unknown key', () => {
    expect(getAdapter('nope')).toBeUndefined();
  });
});
