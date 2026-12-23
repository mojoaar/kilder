import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

const ARTICLE_PATH = /^\/20\d{2}\/\d{2}\/\d{2}\//;

function dateFromPath(segments: string[]): Date | null {
  const [y, m, d] = segments;
  const iso = `${y}-${m}-${d}`;
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return null;
  return date;
}

/** Lite listing (the full site is 7 MB); markup checked live 2026-12-20. */
export const cnn: SourceAdapter = {
  key: 'cnn',
  name: 'CNN',
  url: 'https://lite.cnn.com/',
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html);
    assertSafeMarkup($._root);
    const items: RawItem[] = [];
    $('a[href]').each((_, el) => {
      if (items.length >= 30) return false;
      const href = $(el).attr('href') ?? '';
      if (!ARTICLE_PATH.test(href)) return;
      const title = $(el).text().replace(/\s+/g, ' ').trim();
      if (title.length < 10) return;
      const segments = href.split('/').filter(Boolean); // [YYYY, MM, DD, section, slug]
      items.push({
        title,
        url: href,
        section: segments[3] ?? null,
        publishedAt: dateFromPath(segments.slice(0, 3)),
      });
    });
    return items;
  },
};
