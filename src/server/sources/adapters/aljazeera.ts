import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

const ARTICLE_PATH = /^\/(news|sport|economy|features)\/\d{4}\/\d{2}\/\d{2}\//;

/** Listing markup checked live 2026-12-20; fixture saved from the same response. */
export const aljazeera: SourceAdapter = {
  key: 'aljazeera',
  name: 'Al Jazeera',
  url: 'https://www.aljazeera.com/',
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
      items.push({ title, url: href });
    });
    return items;
  },
};
