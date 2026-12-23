import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

const BASE = 'https://www.unite.ai';

/** Unite.AI's Cybersecurity series page: story cards with title, link and thumbnail. */
export const uniteai = {
  key: 'uniteai',
  name: 'Unite.AI (Cybersecurity)',
  url: `${BASE}/series/cybersecurity/`,
  homeUrl: `${BASE}/series/cybersecurity/`,
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html);
    assertSafeMarkup($._root);
    const items: RawItem[] = [];
    const seen = new Set<string>();
    $('li.mvp-blog-story-wrap').each((_, el) => {
      if (items.length >= 30) return false;
      const card = $(el);
      const anchor = card.find('a[rel="bookmark"]').first();
      const href = anchor.attr('href') ?? '';
      const title = card.find('h2').first().text().replace(/\s+/g, ' ').trim();
      let url: URL;
      try {
        url = new URL(href, BASE);
      } catch {
        return;
      }
      if (!url.hostname.endsWith('unite.ai') || seen.has(url.pathname) || title.length < 10) return;
      seen.add(url.pathname);
      const img = card.find('img').first();
      const imageUrl = img.attr('src') ?? img.attr('data-src') ?? undefined;
      items.push({ title, url: url.toString(), section: 'cybersecurity', publishedAt: null, imageUrl });
    });
    return items;
  },
} satisfies SourceAdapter;
