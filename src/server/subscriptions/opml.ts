import * as cheerio from 'cheerio';
import type { Element } from 'domhandler';
import { asc, eq } from 'drizzle-orm';
import { escapeHtml } from '@/lib/html';
import { parseTags } from '@/lib/tags';
import { db } from '../db';
import { sources, subscriptions } from '../db/schema';
import { RSS_SOURCE_ADAPTERS } from '../sources/adapters/rss-sources';
import { getAdapter } from '../sources/registry';
import { canonicalizeUrl } from '../sources/url';
import { assertSafeMarkup, MarkupTooComplexError } from '../sources/markup';
import { createSuggestion } from '../suggestions/service';
import { upsertSubscriptions } from './service';

const RSS_ADAPTER_BY_KEY = new Map(RSS_SOURCE_ADAPTERS.map((a) => [a.key, a]));

export const MAX_OPML_BYTES = 512 * 1024;
export const MAX_OPML_OUTLINES = 200;
export const MAX_OPML_SUGGESTIONS = 10;

export type OpmlRenderEntry = {
  name: string;
  xmlUrl: string;
  htmlUrl?: string | null;
  tags: string[];
};

export type OpmlParsedOutline = {
  title: string;
  xmlUrl: string;
  htmlUrl: string | null;
  tags: string[];
};

function getAttr(el: Element, name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(el.attribs ?? {})) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function validHttpUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return trimmed;
  } catch {
    return null;
  }
}

function renderFeedOutline(entry: OpmlRenderEntry, extraTags: string[], indent: string): string {
  const name = escapeHtml(entry.name);
  const xmlUrl = escapeHtml(entry.xmlUrl);
  const htmlAttr = entry.htmlUrl ? ` htmlUrl="${escapeHtml(entry.htmlUrl)}"` : '';
  const categoryAttr = extraTags.length > 0 ? ` category="${escapeHtml(extraTags.join(','))}"` : '';
  return `${indent}<outline type="rss" text="${name}" title="${name}" xmlUrl="${xmlUrl}"${htmlAttr}${categoryAttr} />`;
}

export function renderOpml(entries: OpmlRenderEntry[]): string {
  const ungrouped: OpmlRenderEntry[] = [];
  const folders = new Map<string, { entry: OpmlRenderEntry; extraTags: string[] }[]>();

  for (const entry of entries) {
    if (entry.tags.length === 0) {
      ungrouped.push(entry);
    } else {
      const folder = entry.tags[0]!;
      const extraTags = entry.tags.slice(1);
      const list = folders.get(folder) ?? [];
      list.push({ entry, extraTags });
      folders.set(folder, list);
    }
  }

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    '    <title>Kilder Subscriptions</title>',
    '  </head>',
    '  <body>',
  ];

  for (const [folder, items] of folders) {
    const escapedFolder = escapeHtml(folder);
    lines.push(`    <outline text="${escapedFolder}" title="${escapedFolder}">`);
    for (const { entry, extraTags } of items) {
      lines.push(renderFeedOutline(entry, extraTags, '      '));
    }
    lines.push('    </outline>');
  }

  for (const entry of ungrouped) {
    lines.push(renderFeedOutline(entry, [], '    '));
  }

  lines.push('  </body>', '</opml>', '');
  return lines.join('\n');
}

export function parseOpml(xml: string): OpmlParsedOutline[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  assertSafeMarkup($._root);
  const results: OpmlParsedOutline[] = [];

  $('outline').each((_, node) => {
    if (results.length >= MAX_OPML_OUTLINES) return false;
    const rawXmlUrl = getAttr(node, 'xmlUrl');
    const xmlUrl = validHttpUrl(rawXmlUrl);
    if (!xmlUrl) return;

    const htmlUrl = validHttpUrl(getAttr(node, 'htmlUrl'));
    const rawTitle = (getAttr(node, 'title') ?? getAttr(node, 'text') ?? '').trim();
    const title = rawTitle || new URL(xmlUrl).hostname;

    const tagParts: string[] = [];
    const ancestors: Element[] = [];
    let parent = node.parent;
    while (parent && parent.type === 'tag') {
      if (parent.name.toLowerCase() === 'outline' && !getAttr(parent, 'xmlUrl')) {
        ancestors.unshift(parent);
      }
      parent = parent.parent;
    }
    for (const anc of ancestors) {
      const folderLabel = getAttr(anc, 'text') ?? getAttr(anc, 'title');
      if (folderLabel) tagParts.push(folderLabel);
      const ancCategory = getAttr(anc, 'category');
      if (ancCategory) tagParts.push(ancCategory);
    }
    const selfCategory = getAttr(node, 'category');
    if (selfCategory) tagParts.push(selfCategory);

    results.push({
      title: title.slice(0, 120),
      xmlUrl,
      htmlUrl,
      tags: tagParts.length > 0 ? parseTags(tagParts.join(',')) : [],
    });
  });

  return results;
}

export async function exportOpmlForUser(userId: string): Promise<string> {
  const rows = await db
    .select({
      key: sources.key,
      name: sources.name,
      xmlUrl: sources.url,
      htmlUrl: sources.homeUrl,
      tags: subscriptions.tags,
    })
    .from(subscriptions)
    .innerJoin(sources, eq(subscriptions.sourceId, sources.id))
    .where(eq(subscriptions.userId, userId))
    .orderBy(asc(sources.name));

  return renderOpml(
    rows.map((row) => {
      const rssAdapter = RSS_ADAPTER_BY_KEY.get(row.key);
      if (rssAdapter) {
        return {
          name: row.name,
          xmlUrl: rssAdapter.url,
          htmlUrl: row.htmlUrl ?? rssAdapter.homeUrl ?? null,
          tags: row.tags,
        };
      }
      return {
        name: row.name,
        xmlUrl: row.xmlUrl,
        htmlUrl: row.htmlUrl,
        tags: row.tags,
      };
    }),
  );
}

function safeCanonical(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return canonicalizeUrl(url);
  } catch {
    return null;
  }
}

export async function importOpmlForUser(
  userId: string,
  xml: string,
  options: { suggestUnmatched?: boolean } = {},
): Promise<
  | { ok: true; matchedCount: number; unmatchedCount: number; suggestedCount: number }
  | { error: 'too_large' | 'empty' }
> {
  if (Buffer.byteLength(xml, 'utf8') > MAX_OPML_BYTES) {
    return { error: 'too_large' };
  }
  let outlines: OpmlParsedOutline[];
  try {
    outlines = parseOpml(xml);
  } catch (error) {
    // A hostile document that exceeds DOM complexity bounds is reported as an
    // ordinary import rejection, not a process-level failure.
    if (error instanceof MarkupTooComplexError) return { error: 'too_large' };
    throw error;
  }
  if (outlines.length === 0) {
    return { error: 'empty' };
  }

  const enabledSources = await db
    .select({
      id: sources.id,
      key: sources.key,
      url: sources.url,
      homeUrl: sources.homeUrl,
    })
    .from(sources)
    .where(eq(sources.enabled, true));

  const byUrl = new Map<string, string>();
  const byHome = new Map<string, string>();
  for (const s of enabledSources) {
    const adapter = getAdapter(s.key);
    for (const candidate of [s.url, adapter?.url]) {
      const cUrl = safeCanonical(candidate);
      if (cUrl && !byUrl.has(cUrl)) byUrl.set(cUrl, s.id);
    }
    for (const candidate of [s.homeUrl, adapter?.homeUrl]) {
      const cHome = safeCanonical(candidate);
      if (cHome && !byHome.has(cHome)) byHome.set(cHome, s.id);
    }
  }

  let matchedCount = 0;
  let unmatchedCount = 0;
  let suggestedCount = 0;
  let suggestionAttempts = 0;
  const matchedEntries: { sourceId: string; tags?: string[] }[] = [];

  for (const outline of outlines) {
    const cXml = safeCanonical(outline.xmlUrl);
    const cHtml = safeCanonical(outline.htmlUrl);
    const sourceId =
      (cXml ? byUrl.get(cXml) : undefined) ??
      (cHtml ? byHome.get(cHtml) ?? byUrl.get(cHtml) : undefined) ??
      (cXml ? byHome.get(cXml) : undefined);

    if (sourceId) {
      matchedEntries.push({
        sourceId,
        tags: outline.tags.length > 0 ? outline.tags : undefined,
      });
      matchedCount += 1;
    } else {
      unmatchedCount += 1;
      if (options.suggestUnmatched && suggestionAttempts < MAX_OPML_SUGGESTIONS) {
        suggestionAttempts += 1;
        const created = await createSuggestion(userId, {
          name: outline.title,
          url: outline.xmlUrl,
        });
        if ('id' in created) suggestedCount += 1;
      }
    }
  }

  await upsertSubscriptions(userId, matchedEntries);

  return { ok: true, matchedCount, unmatchedCount, suggestedCount };
}
