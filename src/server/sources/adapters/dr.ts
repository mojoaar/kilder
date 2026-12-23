import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

const BASE = 'https://www.dr.dk';
const ARTICLE_PATH = /^\/nyheder\/[^/]+\/[^/]+/;
const SKIP_PATH = /\/(reels|video|live)\//;

/** Listing markup checked live 2026-12-20; only some cards carry a `<time datetime>`. */
export const dr: SourceAdapter = {
  key: 'dr',
  name: 'DR',
  url: `${BASE}/nyheder`,
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html);
    assertSafeMarkup($._root);
    const items: RawItem[] = [];
    $('a[href]').each((_, el) => {
      if (items.length >= 30) return false;
      const href = $(el).attr('href') ?? '';
      let pathname: string;
      try {
        pathname = new URL(href, `${BASE}/nyheder`).pathname;
      } catch {
        return;
      }
      if (!ARTICLE_PATH.test(pathname) || SKIP_PATH.test(pathname)) return;
      const title = $(el).text().replace(/\s+/g, ' ').trim();
      if (title.length < 10) return;

      let publishedAt: Date | null = null;
      let node = $(el);
      for (let up = 0; up < 5 && node.length; up += 1) {
        node = node.parent();
        const stamp = node.find('time[datetime]').first().attr('datetime');
        if (!stamp) continue;
        const parsed = new Date(stamp);
        if (!Number.isNaN(parsed.getTime())) {
          publishedAt = parsed;
          break;
        }
      }
      items.push({
        title,
        url: pathname,
        section: pathname.split('/')[2] ?? null,
        publishedAt,
      });
    });
    return items;
  },
};
