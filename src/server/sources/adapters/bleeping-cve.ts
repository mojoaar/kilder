import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

const BASE = 'https://www.bleepingcomputer.com';

/** BleepingComputer's CVE tag page: article cards; teasers and images come from enrichment. */
export const bleepingcve: SourceAdapter = {
  key: 'bleepingcve',
  name: 'BleepingComputer (CVE)',
  url: `${BASE}/tag/cve/`,
  homeUrl: `${BASE}/tag/cve/`,
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html);
    assertSafeMarkup($._root);
    const items: RawItem[] = [];
    const seen = new Set<string>();
    $('a.nmic[href]').each((_, el) => {
      if (items.length >= 30) return false;
      const anchor = $(el);
      const href = anchor.attr('href') ?? '';
      let url: URL;
      try {
        url = new URL(href, BASE);
      } catch {
        return;
      }
      if (!url.pathname.startsWith('/news/') || seen.has(url.pathname)) return;
      const title = anchor.find('p').first().text().replace(/\s+/g, ' ').trim() ||
        anchor.text().replace(/\s+/g, ' ').trim();
      if (title.length < 10) return;
      seen.add(url.pathname);
      const segments = url.pathname.split('/').filter(Boolean);
      items.push({
        title,
        url: url.toString(),
        section: segments[1] ?? null,
        publishedAt: null,
      });
    });
    return items;
  },
};
