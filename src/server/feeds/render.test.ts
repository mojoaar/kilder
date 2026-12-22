import { describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';
import type { ItemView } from '@/server/items/service';
import { renderAtom, renderRss } from './render';

const parser = new XMLParser({ ignoreAttributes: false });

function makeItem(overrides: Partial<ItemView> = {}): ItemView {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    sourceId: '22222222-2222-2222-2222-222222222222',
    sourceKey: 'dr',
    sourceName: 'DR',
    title: 'Normal headline',
    url: 'https://dr.dk/a',
    section: null,
    publishedAt: '2026-12-20T10:00:00.000Z',
    teaser: 'Normal teaser',
    imageUrl: 'http://localhost:3000/api/media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp',
    firstSeenAt: '2026-12-20T10:05:00.000Z',
    displayMode: 'headline',
    tags: [],
    saved: false,
    read: false,
    ...overrides,
  };
}

const base = {
  token: 'kf_user-1_sig',
  siteUrl: 'http://localhost:3000',
  siteName: 'Kilder',
  locale: 'en' as const,
  now: new Date('2026-12-21T12:00:00Z'),
};

describe('feed rendering', () => {
  it('renders RSS 2.0 with escaped titles, teasers and image enclosures', async () => {
    const tricky = makeItem({ title: 'Tom & Jerry <script>alert(1)</script>', teaser: 'a < b & c ]]>' });
    const xml = await renderRss({ ...base, items: [tricky] });
    expect(xml).toContain('<rss');
    expect(xml).toContain('<![CDATA[Tom & Jerry <script>alert(1)</script>]]>');
    expect(xml).toContain('http://localhost:3000/api/media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp');

    const parsed = parser.parse(xml) as {
      rss: {
        channel: {
          title: string;
          item: { title: string; description: string; category: unknown };
        };
      };
    };
    expect(parsed.rss.channel.title).toContain('Kilder');
    expect(parsed.rss.channel.item.title).toBe('Tom & Jerry <script>alert(1)</script>');

    const withTerminator = await renderRss({
      ...base,
      items: [makeItem({ title: 'Edge ]]> case', teaser: 'x ]]> y' })],
    });
    const parsedTerminator = parser.parse(withTerminator) as {
      rss: { channel: { item: { title: string; description: string } } };
    };
    expect(parsedTerminator.rss.channel.item.title).toBe('Edge ]]> case');
    const twoTerminators = await renderRss({
      ...base,
      items: [makeItem({ title: 'One ]]> two ]]> three', teaser: 'ok' })],
    });
    const parsedTwo = parser.parse(twoTerminators) as { rss: { channel: { item: { title: string } } } };
    expect(parsedTwo.rss.channel.item.title).toBe('One ]]> two ]]> three');
    expect(parsedTerminator.rss.channel.item.description).toContain('x ]]&gt; y');
    expect(parsed.rss.channel.item.description).toBe(
      '<p>a &lt; b &amp; c ]]&gt;</p><img src="http://localhost:3000/api/media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp" alt="">',
    );
    expect(JSON.stringify(parsed.rss.channel.item.category)).toContain('DR');
  });

  it('renders Atom 1.0 with atom namespace and image links', async () => {
    const tricky = makeItem({ title: 'Tom & Jerry <script>alert(1)</script>', teaser: 'a < b & c ]]>' });
    const xml = await renderAtom({ ...base, items: [tricky] });
    expect(xml).toContain('http://www.w3.org/2005/Atom');
    expect(xml).toContain('http://localhost:3000/api/media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp');
    expect(xml).not.toContain('<script>');
    const parsed = parser.parse(xml) as {
      feed: { title: unknown; entry: { title: unknown; summary: unknown } };
    };
    const text = (value: unknown) =>
      typeof value === 'string' ? value : (value as Record<string, string>)['#text'];
    expect(text(parsed.feed.title)).toContain('Kilder');
    expect(text(parsed.feed.entry.title)).toBe('Tom &amp; Jerry &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(text(parsed.feed.entry.summary)).toBe(
      '<p>a &lt; b &amp; c ]]&gt;</p><img src="http://localhost:3000/api/media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp" alt="">',
    );
    expect(xml).toContain('<category label="DR" term="DR"');
  });

  it('respects a custom maxItems cap', async () => {
    const items = Array.from({ length: 10 }, (_, i) =>
      makeItem({ id: `11111111-1111-1111-1111-${String(i).padStart(12, '0')}`, title: `Item ${i}`, url: `https://dr.dk/${i}` }),
    );
    const parsed = parser.parse(await renderRss({ ...base, items, maxItems: 3 })) as {
      rss: { channel: { item: unknown[] } };
    };
    expect(parsed.rss.channel.item).toHaveLength(3);
  });

  it('renders valid feeds with no items and caps at 100 items', async () => {
    const empty = parser.parse(await renderRss({ ...base, items: [] })) as { rss: { channel: { title: unknown } } };
    expect(String(empty.rss.channel.title)).toContain('Kilder');
    const many = Array.from({ length: 150 }, (_, i) =>
      makeItem({ id: `11111111-1111-1111-1111-${String(i).padStart(12, '0')}`, title: `Item ${i}`, url: `https://dr.dk/${i}` }),
    );
    const parsed = parser.parse(await renderAtom({ ...base, items: many })) as { feed: { entry: unknown[] } };
    expect(parsed.feed.entry).toHaveLength(100);
  });
});
