import { describe, expect, it } from 'vitest';
import { previewFeedUrl } from './preview';

const ATOM_FEED = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Example Atom</title>
  <entry>
    <title>First headline</title>
    <link href="https://blog.example/1" />
    <updated>2026-12-22T09:00:00Z</updated>
  </entry>
  <entry>
    <title>Second headline</title>
    <link href="https://blog.example/2" />
    <updated>2026-12-22T08:00:00Z</updated>
  </entry>
  <entry>
    <title>Third headline</title>
    <link href="https://blog.example/3" />
    <updated>2026-12-22T07:00:00Z</updated>
  </entry>
  <entry>
    <title>Fourth headline</title>
    <link href="https://blog.example/4" />
    <updated>2026-12-22T06:00:00Z</updated>
  </entry>
</feed>`;

describe('previewFeedUrl', () => {
  it('returns item count and up to 3 sample headlines for valid RSS/Atom XML', async () => {
    const res = await previewFeedUrl('https://blog.example/atom.xml', async (url) => ({
      text: ATOM_FEED,
      finalUrl: url,
      contentType: 'application/atom+xml',
    }));
    expect(res).toMatchObject({
      ok: true,
      itemCount: 4,
      sample: [
        { title: 'First headline', url: 'https://blog.example/1', publishedAt: '2026-12-22T09:00:00.000Z' },
        { title: 'Second headline', url: 'https://blog.example/2', publishedAt: '2026-12-22T08:00:00.000Z' },
        { title: 'Third headline', url: 'https://blog.example/3', publishedAt: '2026-12-22T07:00:00.000Z' },
      ],
    });
  });

  it('returns { ok: false, error } for non-feed HTML', async () => {
    const res = await previewFeedUrl('https://blog.example/', async (url) => ({
      text: '<!doctype html><html><body><h1>Not a feed</h1></body></html>',
      finalUrl: url,
      contentType: 'text/html',
    }));
    expect(res.ok).toBe(false);
  });

  it('rejects private/loopback URLs via SSRF check', async () => {
    const res = await previewFeedUrl('http://127.0.0.1/feed.xml');
    expect(res.ok).toBe(false);
  });
});
