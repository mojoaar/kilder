import type { RawItem } from './types';
import { ScrapeError } from './fetch';

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code.startsWith('#')) {
      const hex = code[1] === 'x' || code[1] === 'X';
      const value = Number.parseInt(hex ? code.slice(2) : code.slice(1), hex ? 16 : 10);
      return Number.isFinite(value) && value > 0 && value <= 0x10ffff
        ? String.fromCodePoint(value)
        : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Strips markup and script/style bodies, decodes entities, collapses whitespace. */
export function cleanText(input: string | null | undefined, maxLength: number): string {
  const stripped = (input ?? '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  return decodeEntities(stripped).replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function resolveHttpUrl(raw: string, baseUrl: string): string | null {
  try {
    const url = new URL(raw, baseUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Validates and cleans one scrape result. Zero items or any malformed item means
 * the publisher's page changed shape, which marks the run failed.
 */
export function validateItems(raw: RawItem[], baseUrl: string): RawItem[] {
  if (raw.length === 0) throw new ScrapeError('empty', 'Source returned no items');
  return raw.map((item) => {
    const title = cleanText(item.title, 300);
    if (!title) throw new ScrapeError('invalid', 'Item is missing a title');
    let url: URL;
    try {
      url = new URL(item.url, baseUrl);
    } catch {
      throw new ScrapeError('invalid', `Item has an invalid url: ${item.url}`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new ScrapeError('invalid', `Item has an unsupported url: ${item.url}`);
    }
    let publishedAt: Date | null = null;
    if (item.publishedAt) {
      const date = item.publishedAt instanceof Date ? item.publishedAt : new Date(item.publishedAt);
      if (!Number.isNaN(date.getTime())) publishedAt = date;
    }
    return {
      title,
      url: url.toString(),
      section: item.section ? item.section.trim().slice(0, 80) || null : null,
      publishedAt,
      teaser: cleanText(item.teaser, 500) || null,
      imageUrl: item.imageUrl ? resolveHttpUrl(item.imageUrl, baseUrl) : null,
    };
  });
}
