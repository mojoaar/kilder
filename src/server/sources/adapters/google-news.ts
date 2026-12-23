import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';

export interface GoogleNewsOptions {
  key: string;
  name: string;
  site: string;
  /** The suffix Google News appends to each headline (" - AP News", " - Reuters", ...). */
  sourceSuffix: string;
  hl: string;
  gl: string;
  ceid: string;
}

/**
 * AP News, Reuters and The Guardian answer this server with bot walls (403/401/403),
 * so their news comes from Google News' public RSS search for the site instead.
 */
export function googleNewsScraper(options: GoogleNewsOptions): SourceAdapter {
  const url = `https://news.google.com/rss/search?q=site:${options.site}+when:1d&hl=${options.hl}&gl=${options.gl}&ceid=${options.ceid}`;
  return {
    key: options.key,
    name: options.name,
    url,
    parse(html: string): RawItem[] {
      const $ = cheerio.load(html, { xmlMode: true });
      assertSafeMarkup($._root);
      const items: RawItem[] = [];
      $('item').each((_, el) => {
        if (items.length >= 30) return false;
        const item = $(el);
        let title = item.find('title').first().text().replace(/\s+/g, ' ').trim();
        const suffix = ` - ${options.sourceSuffix}`;
        if (title.endsWith(suffix)) title = title.slice(0, -suffix.length).trim();
        const href = item.find('link').first().text().trim();
        const pub = item.find('pubDate').first().text().trim();
        if (!title || !href) return;
        const parsed = pub ? new Date(pub) : null;
        items.push({
          title,
          url: href,
          section: null,
          publishedAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed : null,
        });
      });
      return items;
    },
  };
}
