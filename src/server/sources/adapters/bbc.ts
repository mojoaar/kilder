import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

/** Listing markup checked live 2026-12-20; fixture saved from the same response. */
export const bbc: SourceAdapter = {
  key: 'bbc',
  name: 'BBC',
  url: 'https://www.bbc.com/news',
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html);
    assertSafeMarkup($._root);
    const items: RawItem[] = [];
    $('a[href^="/news/articles/"]').each((_, el) => {
      if (items.length >= 30) return false;
      const anchor = $(el);
      const href = anchor.attr('href');
      if (!href) return;
      // Card headlines live in a heading; the anchor's own text also holds the standfirst.
      const title = anchor.find('h2, h3').first().text().replace(/\s+/g, ' ').trim();
      if (title.length < 10) return;
      items.push({ title, url: href });
    });
    return items;
  },
};
