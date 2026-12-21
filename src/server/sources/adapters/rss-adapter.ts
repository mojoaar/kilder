import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { cleanText } from '../validate';

export interface RssAdapterOptions {
  key: string;
  name: string;
  /** RSS/Atom feed URL that is scraped. */
  url: string;
  /** Public page shown to users. */
  homeUrl: string;
}

/** Generic RSS 2.0 feed adapter: direct links, descriptions, enclosure or media:content images. */
export function rssFeedAdapter(options: RssAdapterOptions): SourceAdapter {
  return {
    key: options.key,
    name: options.name,
    url: options.url,
    homeUrl: options.homeUrl,
    parse(html: string): RawItem[] {
      const $ = cheerio.load(html, { xmlMode: true });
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
        const enclosure = item.find('enclosure').first().attr('url');
        if (enclosure && /\.(jpe?g|png|webp)(\?|$)|\/images\//i.test(enclosure)) {
          imageUrl = enclosure;
        }
        if (!imageUrl) {
          let bestWidth = 0;
          item.find('media\\:content').each((__, media) => {
            const url = $(media).attr('url');
            const type = ($(media).attr('type') ?? $(media).attr('medium') ?? '').toLowerCase();
            if (!url || (type && !type.includes('image'))) return;
            const width = Number($(media).attr('width') ?? 0);
            if (width >= bestWidth) {
              bestWidth = width;
              imageUrl = url;
            }
          });
        }
        if (!imageUrl) {
          const thumb = item.find('media\\:thumbnail').first().attr('url');
          if (thumb) imageUrl = thumb;
        }
        let itemUrl = link;
        try {
          const parsedLink = new URL(link);
          if (parsedLink.protocol === 'http:') {
            parsedLink.protocol = 'https:';
            itemUrl = parsedLink.toString();
          }
        } catch {
          itemUrl = link;
        }
        let section: string | null = null;
        try {
          const segments = new URL(itemUrl).pathname.split('/').filter(Boolean);
          section = segments[0] && segments[0] !== 'a' && segments[0] !== 'artikkel' ? segments[0] : null;
        } catch {
          section = null;
        }
        items.push({
          title,
          url: itemUrl,
          section,
          publishedAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed : null,
          teaser: description || undefined,
          imageUrl,
        });
      });
      return items;
    },
  };
}
