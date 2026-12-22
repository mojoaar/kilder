import { Feed } from 'feed';
import { translate } from '@/i18n/messages';
import type { Locale } from '@/i18n/routing';
import { escapeHtml } from '@/lib/html';
import type { ItemView } from '@/server/items/service';
import { feedUrls } from './tokens';

export type FeedRenderOptions = {
  token: string;
  siteUrl: string;
  siteName: string;
  locale: Locale;
  items: ItemView[];
  now: Date;
  maxItems?: number;
  queryString?: string;
  filterLabel?: string;
};

// The feed library wraps RSS text in CDATA and marks Atom text as type="html".
function cdataSafe(value: string): string {
  // xml-js already splits the first CDATA terminator itself; pre-split any later ones.
  const first = value.indexOf(']]>');
  if (first === -1) return value;
  const rest = value.slice(first + 3).replaceAll(']]>', ']]]]><![CDATA[>');
  return value.slice(0, first + 3) + rest;
}

/** Safe HTML description: escaped teaser plus the thumbnail for readers that ignore enclosures. */
function itemDescription(item: ItemView): string {
  const parts: string[] = [];
  if (item.teaser) parts.push(`<p>${escapeHtml(item.teaser)}</p>`);
  if (item.imageUrl) parts.push(`<img src="${escapeHtml(item.imageUrl)}" alt="">`);
  return parts.join('');
}

async function buildFeed(options: FeedRenderOptions, mode: 'rss' | 'atom'): Promise<Feed> {
  const base = options.siteUrl.replace(/\/+$/, '');
  const urls = feedUrls(options.token);
  const qs = options.queryString ? `?${options.queryString}` : '';
  const baseTitle = options.siteName === 'Kilder' ? 'Kilder' : `Kilder - ${options.siteName}`;
  const title = options.filterLabel ? `${baseTitle} (${options.filterLabel})` : baseTitle;
  const description = await translate(options.locale, 'feeds.description', {
    siteName: options.siteName,
  });
  const clean = mode === 'atom' ? escapeHtml : cdataSafe;
  const feed = new Feed({
    title: clean(title),
    id: qs ? `${base}/feeds/${options.token}${qs}` : base,
    link: base,
    description: clean(description),
    language: options.locale,
    updated: options.now,
    feedLinks: { rss: `${urls.rss}${qs}`, atom: `${urls.atom}${qs}` },
  });

  for (const item of options.items.slice(0, options.maxItems ?? 100)) {
    feed.addItem({
      title: clean(item.title),
      id: item.url,
      link: item.url,
      date: new Date(item.publishedAt ?? item.firstSeenAt),
      description: itemDescription(item),
      image: item.imageUrl ?? undefined,
      category: [item.sourceName, ...(item.section ? [item.section] : [])].map((name) => ({ name, term: name })),
    });
  }
  return feed;
}

export async function renderRss(options: FeedRenderOptions): Promise<string> {
  return (await buildFeed(options, 'rss')).rss2();
}

export async function renderAtom(options: FeedRenderOptions): Promise<string> {
  return (await buildFeed(options, 'atom')).atom1();
}
