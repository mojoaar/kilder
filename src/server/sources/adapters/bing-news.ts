import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';
import { cleanText } from '../validate';

export interface BingNewsOptions {
  key: string;
  name: string;
  site: string;
  /** Bing News search query (already URL-encoded). */
  query: string;
  homeUrl?: string;
}

/**
 * Bing News RSS: gives direct publisher links, teasers and thumbnail URLs for sites
 * whose own pages block the scraper (AP News, Reuters).
 */
export function bingNewsScraper(options: BingNewsOptions): SourceAdapter {
  const url =
    `https://www.bing.com/news/search?q=${options.query}&format=RSS` +
    '&mkt=en-US&setlang=en-US&cc=US';
  return {
    key: options.key,
    name: options.name,
    url,
    homeUrl: options.homeUrl,
    parse(html: string): RawItem[] {
      const $ = cheerio.load(html, { xmlMode: true });
      assertSafeMarkup($._root);
      const items: RawItem[] = [];
      $('item').each((_, el) => {
        if (items.length >= 30) return false;
        const item = $(el);
        const title = item.find('title').first().text().replace(/\s+/g, ' ').trim();
        const rawLink = item.find('link').first().text().trim();
        if (!title || !rawLink) return;
        let link = rawLink;
        try {
          const parsedLink = new URL(rawLink);
          const unwrapped = parsedLink.searchParams.get('url');
          if (unwrapped) {
            link = unwrapped;
          } else if (parsedLink.hostname !== options.site) {
            const nested = new URL(rawLink);
            const candidate = [...nested.searchParams.values()].find((value) => {
              try {
                return new URL(value).hostname.replace(/^www\./, '') === options.site;
              } catch {
                return false;
              }
            });
            if (candidate) link = candidate;
          }
        } catch {
          return;
        }
        let host = '';
        try {
          host = new URL(link).hostname.replace(/^www\./, '');
        } catch {
          return;
        }
        if (host !== options.site) return;

        const description = cleanText(item.find('description').first().text(), 500);
        const pub = item.find('pubDate').first().text().trim();
        const parsed = pub ? new Date(pub) : null;
        let imageUrl: string | undefined;
        item.find('*').each((__, node) => {
          if (imageUrl) return false;
          const tag = (node as { name?: string }).name?.toLowerCase() ?? '';
          if (tag === 'news:image') {
            const value = $(node).text().trim();
            if (value.startsWith('http://') || value.startsWith('https://')) {
              imageUrl = value.replace(/^http:\/\//, 'https://');
            }
          }
        });
        items.push({
          title,
          url: link,
          section: null,
          publishedAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed : null,
          teaser: description || undefined,
          imageUrl,
        });
      });
      return items;
    },
  };
}
