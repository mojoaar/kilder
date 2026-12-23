import { describe, expect, it } from 'vitest';
import { MarkupTooComplexError } from '../markup';
import { rssFeedAdapter } from './rss-adapter';

describe('rssFeedAdapter', () => {
  it('parses Atom 1.0 feeds with alternate links, summary HTML, updated date, and image enclosures', () => {
    const atom = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Example Atom Blog</title>
  <link rel="self" href="https://blog.example/feed.atom"/>
  <entry>
    <title>  First   Atom Post  </title>
    <link rel="self" href="https://blog.example/api/entries/1"/>
    <link rel="alternate" type="text/html" href="https://blog.example/posts/first-atom-post"/>
    <link rel="enclosure" type="image/jpeg" href="https://blog.example/img/cover.jpg"/>
    <updated>2026-12-22T08:00:00Z</updated>
    <summary type="html">&lt;p&gt;Hello &lt;b&gt;Atom&lt;/b&gt; world&lt;/p&gt;</summary>
  </entry>
  <entry>
    <title>Relative Link Entry</title>
    <link href="/news/second-entry"/>
    <published>2026-12-21T10:30:00Z</published>
    <content type="html">&lt;div&gt;Body fallback text&lt;/div&gt;</content>
  </entry>
</feed>`;

    const adapter = rssFeedAdapter({
      key: 'atom-blog',
      name: 'Atom Blog',
      url: 'https://blog.example/feed.atom',
      homeUrl: 'https://blog.example',
    });

    expect(adapter.homeUrl).toBe('https://blog.example');
    const items = adapter.parse(atom);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      title: 'First Atom Post',
      url: 'https://blog.example/posts/first-atom-post',
      section: 'posts',
      publishedAt: new Date('2026-12-22T08:00:00Z'),
      teaser: 'Hello Atom world',
      imageUrl: 'https://blog.example/img/cover.jpg',
    });
    expect(items[1]).toMatchObject({
      title: 'Relative Link Entry',
      url: 'https://blog.example/news/second-entry',
      section: 'news',
      publishedAt: new Date('2026-12-21T10:30:00Z'),
      teaser: 'Body fallback text',
    });
  });

  it('preserves http:// links when the target host is not known to serve https', () => {
    const rss = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0">
  <channel>
    <item>
      <title>Legacy HTTP Article Title</title>
      <link>http://legacy.example/archive/post-1</link>
      <pubDate>Tue, 22 Dec 2026 09:00:00 GMT</pubDate>
      <description>Plain HTTP host article.</description>
    </item>
  </channel>
</rss>`;

    const adapter = rssFeedAdapter({
      key: 'legacy',
      name: 'Legacy Feed',
      url: 'http://legacy.example/rss.xml',
      homeUrl: 'http://legacy.example',
    });

    const items = adapter.parse(rss);
    expect(items).toHaveLength(1);
    expect(items[0]!.url).toBe('http://legacy.example/archive/post-1');
  });

  it('skips non-image enclosures/media:content and picks the widest media:content image', () => {
    const rss = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <item>
      <title>Podcast and Multi-Size Media</title>
      <link>https://media.example/story-1</link>
      <enclosure url="https://media.example/audio/episode.mp3" />
      <media:content url="https://media.example/video/clip.mp4" medium="video" type="video/mp4" width="1920" />
      <media:content url="https://media.example/img/small.jpg" medium="image" width="320" />
      <media:content url="https://media.example/img/large.jpg" medium="image" width="1200" />
    </item>
  </channel>
</rss>`;

    const adapter = rssFeedAdapter({
      key: 'media',
      name: 'Media Feed',
      url: 'https://media.example/rss.xml',
      homeUrl: 'https://media.example',
    });

    const items = adapter.parse(rss);
    expect(items).toHaveLength(1);
    expect(items[0]!.imageUrl).toBe('https://media.example/img/large.jpg');
  });
});

describe('rssFeedAdapter hostile markup', () => {
  const adapter = rssFeedAdapter({
    key: 'hostile',
    name: 'Hostile Feed',
    url: 'https://hostile.example/rss.xml',
    homeUrl: 'https://hostile.example',
  });

  it(
    'rejects an item with ~25,000 media children with a bounded error instead of the quadratic removeSubsets path',
    { timeout: 30_000 },
    () => {
      const media = Array.from(
        { length: 25_000 },
        (_, i) => `<media:content url="https://hostile.example/i${i}.jpg" medium="image" width="100"/>`,
      ).join('');
      const xml = `<rss><channel><item>
        <title>Hostile wide media item</title>
        <link>https://hostile.example/story</link>
        ${media}
      </item></channel></rss>`;

      expect(() => adapter.parse(xml)).toThrowError(MarkupTooComplexError);
    },
  );

  it(
    'rejects 4800+ nested tags with a bounded error instead of a RangeError stack overflow',
    { timeout: 30_000 },
    () => {
      const nested = '<a>'.repeat(4800) + '</a>'.repeat(4800);
      const xml = `<rss><channel><item>
        <title>Hostile deep item</title>
        <link>https://hostile.example/deep</link>
        ${nested}
      </item></channel></rss>`;

      expect(() => adapter.parse(xml)).toThrowError(MarkupTooComplexError);
    },
  );
});
