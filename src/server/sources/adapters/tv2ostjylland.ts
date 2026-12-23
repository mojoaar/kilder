import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

const BASE = 'https://www.tv2ostjylland.dk';
const ARTICLE_PATH = /^\/([a-zæøå-]+)\/[a-zæøå0-9-]{10,}\/?$/i;

/** Listing markup checked live 2026-12-20; section is the first path segment (by, e.g. aarhus). */
export const tv2ostjylland: SourceAdapter = {
  key: 'tv2ostjylland',
  name: 'TV2 Østjylland',
  url: `${BASE}/`,
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html);
    assertSafeMarkup($._root);
    const items: RawItem[] = [];
    const seen = new Set<string>();
    $('a[href]').each((_, el) => {
      if (items.length >= 30) return false;
      const anchor = $(el);
      const href = anchor.attr('href') ?? '';
      let pathname: string;
      try {
        pathname = new URL(href, BASE).pathname;
      } catch {
        return;
      }
      const match = ARTICLE_PATH.exec(pathname);
      if (!match) return;
      const key = pathname.replace(/\/+$/, '');
      if (seen.has(key)) return;
      const heading = anchor.find('h2, h3, h4').first().text().replace(/\s+/g, ' ').trim();
      const title = heading || anchor.text().replace(/\s+/g, ' ').trim();
      if (title.length < 15) return;
      seen.add(key);
      let publishedAt: Date | null = null;
      let node = anchor;
      for (let up = 0; up < 4 && node.length; up += 1) {
        node = node.parent();
        const stamp = node.find('time[datetime]').first().attr('datetime');
        if (!stamp) continue;
        const parsed = new Date(stamp);
        if (!Number.isNaN(parsed.getTime())) {
          publishedAt = parsed;
          break;
        }
      }
      items.push({ title, url: key, section: match[1], publishedAt });
    });
    return items;
  },
};
