import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';

const BASE = 'https://nyheder.tv2.dk';
const ARTICLE_PATH = /^\/(?!live\/)[^/]+\/\d{4}-\d{2}-\d{2}-/;

function dateFromSlug(pathname: string): Date | null {
  const match = /\/(\d{4}-\d{2}-\d{2})-/.exec(pathname);
  if (!match) return null;
  const date = new Date(`${match[1]}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Listing markup checked live 2026-12-20; live blogs under /live/ are skipped. */
export const tv2: SourceAdapter = {
  key: 'tv2',
  name: 'TV2',
  url: `${BASE}/nyheder`,
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html);
    const items: RawItem[] = [];
    $('a[href]').each((_, el) => {
      if (items.length >= 30) return false;
      const href = $(el).attr('href') ?? '';
      let url: URL;
      try {
        url = new URL(href, `${BASE}/nyheder`);
      } catch {
        return;
      }
      if (url.hostname !== 'nyheder.tv2.dk' || !ARTICLE_PATH.test(url.pathname)) return;
      const anchor = $(el);
      // Anchor text can start with the section kicker ("Krimi …"); the heading does not.
      const heading = anchor.find('h2, h3, h4').first().text().replace(/\s+/g, ' ').trim();
      const title = heading || anchor.text().replace(/\s+/g, ' ').trim();
      if (title.length < 10) return;
      items.push({
        title,
        url: url.pathname,
        section: url.pathname.split('/')[1] ?? null,
        publishedAt: dateFromSlug(url.pathname),
      });
    });
    return items;
  },
};
