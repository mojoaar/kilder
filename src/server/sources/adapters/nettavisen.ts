import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

const BASE = 'https://www.nettavisen.no';

/** Nettavisen's /nyheter listing: server-rendered NewsArticle cards with title, link and image. */
export const nettavisen: SourceAdapter = {
  key: 'nettavisen',
  name: 'Nettavisen',
  url: `${BASE}/nyheter/`,
  homeUrl: `${BASE}/nyheter/`,
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html);
    assertSafeMarkup($._root);
    const items: RawItem[] = [];
    const seen = new Set<string>();
    $('[itemtype="http://schema.org/NewsArticle"]').each((_, el) => {
      if (items.length >= 30) return false;
      const card = $(el);
      const link = card.find('a[href]').first().attr('href') ?? '';
      let url: URL;
      try {
        url = new URL(link, BASE);
      } catch {
        return;
      }
      if (!url.pathname.startsWith('/nyheter/') || url.pathname === '/nyheter/') return;
      const key = url.pathname;
      if (seen.has(key)) return;
      const title = card.find('h2').first().text().replace(/\s+/g, ' ').trim();
      if (title.length < 10) return;
      seen.add(key);
      let imageUrl: string | undefined;
      const img = card.find('img').first();
      const srcset = img.attr('srcset') ?? '';
      if (srcset) {
        let best = '';
        let bestWidth = 0;
        for (const part of srcset.split(',')) {
          const [candidate, descriptor] = part.trim().split(/\s+/);
          const width = Number((descriptor ?? '').replace('w', ''));
          if (candidate && width >= bestWidth) {
            bestWidth = width;
            best = candidate;
          }
        }
        if (best) imageUrl = best;
      }
      imageUrl ??= img.attr('src');
      items.push({
        title,
        url: url.toString(),
        section: 'nyheter',
        publishedAt: null,
        imageUrl,
      });
    });
    return items;
  },
};
