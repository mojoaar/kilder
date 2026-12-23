import * as cheerio from 'cheerio';
import type { RawItem, SourceAdapter } from '../types';
import { assertSafeMarkup } from '../markup';
import { cleanText } from '../validate';

export type RssFeedOptions = {
  key: string;
  name: string;
  /** Feed XML endpoint fetched on each scrape. */
  url: string;
  /** Public site URL used for section inference and relative link resolution. */
  homeUrl: string;
};

function stripWww(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '');
}

type CheerioSelection = ReturnType<cheerio.CheerioAPI>;

function extractEntryLink($: cheerio.CheerioAPI, $el: CheerioSelection): string {
  const links = $el.find('link').toArray();
  for (const link of links) {
    const $link = $(link);
    const rel = ($link.attr('rel') ?? '').trim().toLowerCase();
    const href = ($link.attr('href') ?? '').trim();
    if (href && (rel === '' || rel === 'alternate')) {
      return href;
    }
  }
  for (const link of links) {
    const text = $(link).text().trim();
    if (text) return text;
  }
  return '';
}

function looksLikeImageUrl(url: string): boolean {
  return /\.(?:jpe?g|png|webp|gif|avif)(?:[?#]|$)/i.test(url);
}

function extractEntryImage($: cheerio.CheerioAPI, $el: CheerioSelection, baseUrl: string): string | null {
  const enclosureEl = $el.find('enclosure').first();
  const enclosureType = (enclosureEl.attr('type') ?? '').toLowerCase();
  const enclosureUrl = (enclosureEl.attr('url') ?? '').trim();
  let rawImage =
    enclosureUrl &&
    (enclosureType.startsWith('image/') || (!enclosureType && looksLikeImageUrl(enclosureUrl)))
      ? enclosureUrl
      : '';

  if (!rawImage) {
    $el.find('link[rel="enclosure"]').each((_, link) => {
      if (rawImage) return false;
      const $link = $(link);
      const type = ($link.attr('type') ?? '').toLowerCase();
      const href = ($link.attr('href') ?? '').trim();
      if (href && (type.startsWith('image/') || (!type && looksLikeImageUrl(href)))) {
        rawImage = href;
      }
    });
  }

  if (!rawImage) {
    let bestWidth = -1;
    $el.find('media\\:content').each((_, media) => {
      const $media = $(media);
      const url = ($media.attr('url') ?? '').trim();
      if (!url) return;
      const medium = ($media.attr('medium') ?? '').toLowerCase();
      const type = ($media.attr('type') ?? '').toLowerCase();
      if (medium && medium !== 'image') return;
      if (type && !type.startsWith('image/')) return;
      const width = Number.parseInt($media.attr('width') ?? '0', 10);
      const score = Number.isFinite(width) ? width : 0;
      if (!rawImage || score > bestWidth) {
        rawImage = url;
        bestWidth = score;
      }
    });
  }

  if (!rawImage) {
    rawImage = $el.find('media\\:thumbnail').first().attr('url') ?? '';
  }

  if (!rawImage) return null;
  try {
    const parsed = new URL(rawImage.trim(), baseUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function rssFeedAdapter(options: RssFeedOptions): SourceAdapter {
  let homeParsed: URL | null = null;
  try {
    homeParsed = new URL(options.homeUrl);
  } catch {
    homeParsed = null;
  }

  return {
    key: options.key,
    name: options.name,
    url: options.url,
    homeUrl: options.homeUrl,
    parse(xml: string): RawItem[] {
      const $ = cheerio.load(xml, { xmlMode: true });
      assertSafeMarkup($._root);
      const items: RawItem[] = [];
      $('item, entry').each((_, el) => {
        if (items.length >= 30) return false;
        const $el = $(el);
        const title = $el.find('title').first().text().replace(/\s+/g, ' ').trim();
        const link = extractEntryLink($, $el);
        if (!title || title.length < 6 || !link) return;

        let parsedLink: URL;
        try {
          parsedLink = new URL(link, options.homeUrl);
        } catch {
          return;
        }
        if (parsedLink.protocol !== 'http:' && parsedLink.protocol !== 'https:') return;
        if (
          parsedLink.protocol === 'http:' &&
          homeParsed?.protocol === 'https:' &&
          stripWww(parsedLink.hostname) === stripWww(homeParsed.hostname)
        ) {
          parsedLink.protocol = 'https:';
        }

        const pubText = (
          $el.find('pubDate').first().text() ||
          $el.find('published').first().text() ||
          $el.find('updated').first().text() ||
          $el.find('dc\\:date').first().text() ||
          $el.find('atom\\:updated').first().text()
        ).trim();
        const pub = pubText ? new Date(pubText) : null;
        const publishedAt = pub && !Number.isNaN(pub.getTime()) ? pub : null;

        const rawDesc =
          $el.find('description').first().text() ||
          $el.find('summary').first().text() ||
          $el.find('atom\\:summary').first().text() ||
          $el.find('content').first().text() ||
          $el.find('content\\:encoded').first().text();
        const teaser = rawDesc ? cleanText(rawDesc, 500) || null : null;

        const imageUrl = extractEntryImage($, $el, options.homeUrl);

        const seg = parsedLink.pathname.split('/').filter(Boolean)[0];
        const section = seg && seg.length <= 24 && !/\d{3,}/.test(seg) ? seg : null;
        items.push({ title, url: parsedLink.toString(), section, publishedAt, teaser, imageUrl });
      });
      return items;
    },
  };
}
