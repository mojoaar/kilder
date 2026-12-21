import { Feed } from 'feed';
import { translate } from '@/i18n/messages';
import type { Locale } from '@/i18n/routing';
import type { ItemView } from '@/server/items/service';
import { feedUrls } from './tokens';

const MAX_ITEMS = 100;

export type FeedRenderOptions = {
  token: string;
  siteUrl: string;
  siteName: string;
  locale: Locale;
  items: ItemView[];
  now: Date;
};

// The feed library wraps RSS text in CDATA and marks Atom text as type="html".
function cdataSafe(value: string): string {
  // xml-js mangles CDATA terminators, so drop the trailing bracket instead.
  return value.replaceAll(']]>', ']]');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function buildFeed(options: FeedRenderOptions, mode: 'rss' | 'atom'): Promise<Feed> {
  const base = options.siteUrl.replace(/\/+$/, '');
  const urls = feedUrls(options.token);
  const description = await translate(options.locale, 'feeds.description', {
    siteName: options.siteName,
  });
  const clean = mode === 'atom' ? escapeHtml : cdataSafe;
  const feed = new Feed({
    title: options.siteName === 'Kilder' ? 'Kilder' : `Kilder — ${options.siteName}`,
    id: base,
    link: base,
    description: clean(description),
    language: options.locale,
    updated: options.now,
    feedLinks: { rss: urls.rss, atom: urls.atom },
  });

  for (const item of options.items.slice(0, MAX_ITEMS)) {
    feed.addItem({
      title: clean(item.title),
      id: item.url,
      link: item.url,
      date: new Date(item.publishedAt ?? item.firstSeenAt),
      description: clean(item.teaser ?? ''),
      image: item.imageUrl ?? undefined,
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
