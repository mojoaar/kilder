import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

const BASE = 'https://videnskab.dk';

/** Videnskab.dk theme page: article cards with title, image and date. */
export const videnskab: SourceAdapter = {
  key: 'videnskab',
  name: 'Videnskab.dk (Kunstig intelligens)',
  url: `${BASE}/tema/kunstig-intelligens/`,
  homeUrl: `${BASE}/tema/kunstig-intelligens/`,
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html);
    assertSafeMarkup($._root);
    const items: RawItem[] = [];
    const seen = new Set<string>();
    $('h3.card__title a[href]').each((_, el) => {
      if (items.length >= 30) return false;
      const anchor = $(el);
      const title = anchor.text().replace(/\s+/g, ' ').trim();
      let url: URL;
      try {
        url = new URL(anchor.attr('href') ?? '', BASE);
      } catch {
        return;
      }
      if (!url.hostname.endsWith('videnskab.dk') || seen.has(url.pathname)) return;
      if (url.pathname.startsWith('/tema/') || url.pathname.startsWith('/genre/')) return;
      if (title.length < 10) return;
      seen.add(url.pathname);
      const card = anchor.closest('.card');
      const scope = card.length ? card : anchor.parent().parent();
      const imageUrl = scope.find('img').first().attr('src') ?? undefined;
      const stamp = scope.find('time[datetime]').first().attr('datetime');
      const parsed = stamp ? new Date(stamp) : null;
      const segments = url.pathname.split('/').filter(Boolean);
      items.push({
        title,
        url: url.toString(),
        section: segments[0] ?? null,
        publishedAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed : null,
        imageUrl,
      });
    });
    return items;
  },
};
