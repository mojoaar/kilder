import * as cheerio from 'cheerio';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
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
export type EnrichOptions = {
  limit?: number;
  concurrency?: number;
  fetcher?: typeof fetchText;
  save?: typeof saveThumbnail;
};

export const ENRICH_LIMIT = 60;
export const ENRICH_CONCURRENCY = 4;

export async function enrichItems(items: EnrichableItem[], opts: EnrichOptions = {}): Promise<void> {
  const limit = opts.limit ?? ENRICH_LIMIT;
  const concurrency = Math.max(1, opts.concurrency ?? ENRICH_CONCURRENCY);
  const fetcher = opts.fetcher ?? fetchText;
  const save = opts.save ?? saveThumbnail;
  const pending = items.filter((item) => !item.teaser || !item.imageKey).slice(0, limit);

  let next = 0;
  const worker = async () => {
    while (next < pending.length) {
      const item = pending[next++]!;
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
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
}

/** Re-enriches the source's newest items that still lack a teaser or thumbnail. */
export async function enrichSourcePending(sourceId: string, opts: EnrichOptions = {}): Promise<void> {
  const limit = opts.limit ?? ENRICH_LIMIT;
  const rows = await db
    .select({
      id: itemsTable.id,
      url: itemsTable.url,
      teaser: itemsTable.teaser,
      imageKey: itemsTable.imageKey,
    })
    .from(itemsTable)
    .where(and(eq(itemsTable.sourceId, sourceId), or(isNull(itemsTable.teaser), isNull(itemsTable.imageKey))))
    .orderBy(desc(itemsTable.firstSeenAt))
    .limit(limit);
  await enrichItems(rows, { ...opts, limit });
}
