import * as cheerio from 'cheerio';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { items as itemsTable } from '../db/schema';
import { saveThumbnail } from '../media/store';
import { fetchText } from './fetch';
import { cleanText } from './validate';

/** Pulls teaser and thumbnail candidates from an article page's meta tags. */
export function extractMetadata(
  html: string,
  baseUrl: string,
): { teaser: string | null; imageUrl: string | null } {
  const $ = cheerio.load(html);
  const description =
    $('meta[property="og:description"]').attr('content') ??
    $('meta[name="description"]').attr('content') ??
    '';
  const rawImage =
    $('meta[property="og:image"]').attr('content') ??
    $('meta[name="twitter:image"]').attr('content') ??
    '';

  let imageUrl: string | null = null;
  if (rawImage) {
    try {
      const url = new URL(rawImage, baseUrl);
      if (url.protocol === 'http:' || url.protocol === 'https:') imageUrl = url.toString();
    } catch {
      imageUrl = null;
    }
  }
  return { teaser: cleanText(description, 500) || null, imageUrl };
}

export type EnrichableItem = {
  id: string;
  url: string;
  teaser: string | null;
  imageKey: string | null;
};

/**
 * Best-effort enrichment of newly scraped items: fetch the article page for its
 * og:description/og:image and store a thumbnail. Missing data is not a failure.
 */
export async function enrichItems(
  items: EnrichableItem[],
  opts: { limit?: number; fetcher?: typeof fetchText; save?: typeof saveThumbnail } = {},
): Promise<void> {
  const limit = opts.limit ?? 20;
  const fetcher = opts.fetcher ?? fetchText;
  const save = opts.save ?? saveThumbnail;
  const pending = items.filter((item) => !item.teaser || !item.imageKey).slice(0, limit);

  for (const item of pending) {
    try {
      const { text, finalUrl } = await fetcher(item.url);
      const meta = extractMetadata(text, finalUrl);
      const updates: { teaser?: string; imageKey?: string } = {};
      if (!item.teaser && meta.teaser) updates.teaser = meta.teaser;
      if (!item.imageKey && meta.imageUrl) {
        const key = await save(item.id, meta.imageUrl);
        if (key) updates.imageKey = key;
      }
      if (Object.keys(updates).length > 0) {
        await db.update(itemsTable).set(updates).where(eq(itemsTable.id, item.id));
      }
    } catch {
      // enrichment is best effort; the item stays without teaser/thumbnail
    }
  }
}
