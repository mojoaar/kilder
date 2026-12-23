import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';
import { cleanText } from '../validate';

const BASE = 'https://www.theguardian.com';

/** The Guardian's own public RSS feed: direct article links, teaser and images in media:content. */
export const guardian: SourceAdapter = {
  key: 'guardian',
  name: 'The Guardian (Europe)',
  url: `${BASE}/world/europe-news/rss`,
  homeUrl: `${BASE}/world/europe-news`,
  parse(html: string): RawItem[] {
    const $ = cheerio.load(html, { xmlMode: true });
    assertSafeMarkup($._root);
    const items: RawItem[] = [];
    $('item').each((_, el) => {
      if (items.length >= 30) return false;
      const item = $(el);
      const title = item.find('title').first().text().replace(/\s+/g, ' ').trim();
      const link = item.find('link').first().text().trim();
      if (!title || !link) return;
      const description = cleanText(item.find('description').first().text(), 500);
      const pub = item.find('pubDate').first().text().trim();
      const parsed = pub ? new Date(pub) : null;
      let imageUrl: string | undefined;
      let bestWidth = 0;
      item.find('media\\:content').each((__, media) => {
        const url = $(media).attr('url');
        if (!url) return;
        const width = Number($(media).attr('width') ?? 0);
        if (width >= bestWidth) {
          bestWidth = width;
          imageUrl = url;
        }
      });
      let section: string | null = null;
      try {
        section = new URL(link).pathname.split('/').filter(Boolean)[0] ?? null;
      } catch {
        section = null;
      }
      items.push({
        title,
        url: link,
        section,
        publishedAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed : null,
        teaser: description || undefined,
        imageUrl,
      });
    });
    return items;
  },
};
