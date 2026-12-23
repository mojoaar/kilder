import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import dc from 'node:diagnostics_channel';
import { db } from '../db';
import { runMigrations } from '../db/migrate';
import { user as userTable } from '../db/auth-schema';
import { sources, subscriptions } from '../db/schema';
import { resetDb } from '../../test/db';
import { listUserSuggestions } from '../suggestions/service';
import { listSubscriptions } from './service';
import { exportOpmlForUser, importOpmlForUser, parseOpml, renderOpml } from './opml';
import { MarkupTooComplexError } from '../sources/markup';

beforeAll(async () => {
  await runMigrations();
});

beforeEach(async () => {
  await resetDb();
});

/** Captures the SQL text of every statement the postgres driver runs during `fn`. */
async function captureQueries(fn: () => Promise<unknown>): Promise<string[]> {
  const channel = dc.tracingChannel('postgres:query');
  const queries: string[] = [];
  const onStart = (msg: unknown) => {
    const q = (msg as { query?: unknown } | null)?.query;
    if (typeof q === 'string') queries.push(q);
  };
  channel.start.subscribe(onStart);
  try {
    await fn();
  } finally {
    channel.start.unsubscribe(onStart);
  }
  return queries;
}

function subscriptionStatements(queries: string[]): string[] {
  return queries.filter((q) => q.includes('"subscriptions"'));
}

describe('OPML 2.0 export & import', () => {
  it('round-trips renderOpml -> parseOpml preserving titles, URLs, folder tags, and escaping XML characters', () => {
    const xml = renderOpml([
      {
        name: 'DR & "Nyheder" <Live>',
        xmlUrl: 'https://www.dr.dk/nyheder/service/feeds/allenyheder?a=1&b=2',
        htmlUrl: 'https://www.dr.dk',
        tags: ['denmark', 'news'],
      },
      {
        name: 'Ars Technica',
        xmlUrl: 'https://feeds.arstechnica.com/arstechnica/index',
        htmlUrl: null,
        tags: [],
      },
    ]);

    expect(xml).toContain('<opml version="2.0">');
    expect(xml).toContain('DR &amp; &quot;Nyheder&quot; &lt;Live&gt;');
    expect(xml).not.toContain('DR & "Nyheder"');

    const parsed = parseOpml(xml);
    expect(parsed).toEqual([
      {
        title: 'DR & "Nyheder" <Live>',
        xmlUrl: 'https://www.dr.dk/nyheder/service/feeds/allenyheder?a=1&b=2',
        htmlUrl: 'https://www.dr.dk',
        tags: ['denmark', 'news'],
      },
      {
        title: 'Ars Technica',
        xmlUrl: 'https://feeds.arstechnica.com/arstechnica/index',
        htmlUrl: null,
        tags: [],
      },
    ]);
  });

  it('ignores non-http(s) outlines like javascript: and caps output at 200 outlines', () => {
    const manyOutlines = Array.from(
      { length: 225 },
      (_, i) => `<outline type="rss" text="Feed ${i}" xmlUrl="https://example.com/feed-${i}.xml" />`,
    ).join('\n');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0"><body>
  <outline type="rss" text="Evil" xmlUrl="javascript:alert(1)" />
  <outline text="Tech">
    ${manyOutlines}
  </outline>
</body></opml>`;

    const parsed = parseOpml(xml);
    expect(parsed).toHaveLength(200);
    expect(parsed.every((o) => o.xmlUrl.startsWith('https://'))).toBe(true);
    expect(parsed[0]!.tags).toEqual(['tech']);
  });

  it('matches enabled sources by canonical xmlUrl or htmlUrl, subscribes with tags, and optionally suggests unmatched feeds', async () => {
    const [u] = await db
      .insert(userTable)
      .values({ id: 'opml-user', name: 'Reader', email: 'reader@example.com', emailVerified: true })
      .returning();
    await db.insert(sources).values([
      {
        key: 'dr',
        name: 'DR',
        kind: 'rss',
        url: 'https://www.dr.dk/nyheder/service/feeds/allenyheder',
        homeUrl: 'https://www.dr.dk',
        enabled: true,
      },
      {
        key: 'hn',
        name: 'Hacker News',
        kind: 'builtin',
        url: 'https://news.ycombinator.com/news',
        homeUrl: 'https://news.ycombinator.com',
        enabled: true,
      },
      {
        key: 'disabled-src',
        name: 'Disabled',
        kind: 'rss',
        url: 'https://disabled.example/feed.xml',
        enabled: false,
      },
    ]);

    const opml = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0"><body>
  <outline text="Denmark">
    <outline type="rss" text="DR Nyheder" xmlUrl="https://www.dr.dk/nyheder/service/feeds/allenyheder/" />
  </outline>
  <outline text="Tech" category="news">
    <outline type="rss" text="HN" xmlUrl="https://hnrss.org/frontpage" htmlUrl="https://news.ycombinator.com/" />
    <outline type="rss" text="Disabled" xmlUrl="https://disabled.example/feed.xml" />
    <outline type="rss" text="Unknown Blog" xmlUrl="https://unknown.example/atom.xml" />
  </outline>
</body></opml>`;

    const imported = await importOpmlForUser(u!.id, opml, { suggestUnmatched: true });
    expect(imported).toEqual({
      ok: true,
      matchedCount: 2,
      unmatchedCount: 2,
      suggestedCount: 2,
    });

    const subs = await listSubscriptions(u!.id);
    expect(subs).toHaveLength(2);
    const byKey = new Map(subs.map((s) => [s.sourceKey, s.tags]));
    expect(byKey.get('dr')).toEqual(['denmark']);
    expect(byKey.get('hn')).toEqual(['tech', 'news']);

    const suggestions = await listUserSuggestions(u!.id);
    expect(suggestions).toHaveLength(2);

    const exported = await exportOpmlForUser(u!.id);
    const reParsed = parseOpml(exported);
    expect(reParsed).toHaveLength(2);
  });

  it('matches built-in RSS sources by their adapter XML feed URL and exports that XML feed URL', async () => {
    const [u] = await db
      .insert(userTable)
      .values({ id: 'opml-bbc', name: 'Reader', email: 'bbc@example.com', emailVerified: true })
      .returning();
    await db.insert(sources).values({
      key: 'bbc',
      name: 'BBC News',
      kind: 'builtin',
      url: 'https://feeds.bbci.co.uk/news/rss.xml',
      homeUrl: null,
      enabled: true,
    });
    // Even when a built-in source row stores home/section URL in `url` while adapter holds XML feed URL:
    await db.insert(sources).values({
      key: 'arsai',
      name: 'Ars Technica (AI)',
      kind: 'builtin',
      url: 'https://arstechnica.com/ai/',
      homeUrl: 'https://arstechnica.com/ai/',
      enabled: true,
    });

    const opml = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0"><body>
  <outline type="rss" text="Ars" xmlUrl="https://arstechnica.com/ai/feed/" />
</body></opml>`;

    const imported = await importOpmlForUser(u!.id, opml);
    expect(imported).toEqual({ ok: true, matchedCount: 1, unmatchedCount: 0, suggestedCount: 0 });

    const exported = await exportOpmlForUser(u!.id);
    const parsed = parseOpml(exported);
    expect(parsed).toEqual([
      expect.objectContaining({
        title: 'Ars Technica (AI)',
        xmlUrl: 'https://arstechnica.com/ai/feed/',
      }),
    ]);
  });

  it('parses deeply nested outline folders within the explicit bounds', () => {
    const depth = 100;
    const nested =
      '<opml version="2.0"><body>' +
      Array.from({ length: depth }, (_, i) => `<outline text="Folder ${i}">`).join('') +
      `<outline type="rss" text="Leaf" xmlUrl="https://example.com/leaf.xml" />` +
      '</outline>'.repeat(depth) +
      '</body></opml>';

    const parsed = parseOpml(nested);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.title).toBe('Leaf');
    expect(parsed[0]!.xmlUrl).toBe('https://example.com/leaf.xml');
    expect(parsed[0]!.tags).toContain('folder-0');
    expect(parsed[0]!.tags).toContain('folder-7');
    expect(parsed[0]!.tags).toHaveLength(8);
  });

  it('rejects deeply nested outline markup with a bounded error', () => {
    const deep = '<opml version="2.0"><body>' + '<outline text="a">'.repeat(4800) + '</outline>'.repeat(4800) + '</body></opml>';
    expect(() => parseOpml(deep)).toThrowError(MarkupTooComplexError);
  });

  it('maps a complexity error to the ordinary import error category', async () => {
    const deep = '<opml version="2.0"><body>' + '<outline text="a">'.repeat(4800) + '</outline>'.repeat(4800) + '</body></opml>';
    const result = await importOpmlForUser('hostile-user', deep);
    expect(result).toEqual({ error: 'too_large' });
  });

  it('imports 200 outlines with exact counts and batched subscription writes in a constant number of statements', async () => {
    const [u] = await db
      .insert(userTable)
      .values({ id: 'opml-200', name: 'Reader', email: 'bulk@example.com', emailVerified: true })
      .returning();

    const sourceRows: { key: string; name: string; url: string; enabled?: boolean }[] = [];
    for (let i = 0; i < 180; i++) sourceRows.push({ key: `feed-new-${i}`, name: `New ${i}`, url: `https://new-${i}.example/feed.xml` });
    for (let i = 0; i < 5; i++) sourceRows.push({ key: `feed-plain-${i}`, name: `Plain ${i}`, url: `https://plain-${i}.example/feed.xml` });
    sourceRows.push({ key: 'feed-dup', name: 'Dup', url: 'https://dup.example/feed.xml' });
    sourceRows.push({ key: 'feed-keep', name: 'Keep', url: 'https://keep.example/feed.xml' });
    sourceRows.push({ key: 'feed-update', name: 'Update', url: 'https://update.example/feed.xml' });
    sourceRows.push({ key: 'feed-disabled', name: 'Disabled', url: 'https://disabled.example/feed.xml', enabled: false });

    const inserted = await db.insert(sources).values(sourceRows).returning();
    const byKey = new Map(inserted.map((s) => [s.key, s.id]));

    // Pre-existing subscriptions with custom mode/push/tags.
    await db.insert(subscriptions).values([
      { userId: u!.id, sourceId: byKey.get('feed-keep')!, displayMode: 'headline', tags: ['keep'], pushEnabled: false },
      { userId: u!.id, sourceId: byKey.get('feed-update')!, displayMode: 'headline', tags: ['old'], pushEnabled: false },
    ]);

    const outlines: string[] = [];
    for (let i = 0; i < 180; i++) outlines.push(`<outline type="rss" text="New ${i}" xmlUrl="https://new-${i}.example/feed.xml" category="a" />`);
    for (let i = 0; i < 5; i++) outlines.push(`<outline type="rss" text="Plain ${i}" xmlUrl="https://plain-${i}.example/feed.xml" />`);
    outlines.push(`<outline type="rss" text="Dup 1" xmlUrl="https://dup.example/feed.xml" category="one" />`);
    outlines.push(`<outline type="rss" text="Dup 2" xmlUrl="https://dup.example/feed.xml" />`);
    outlines.push(`<outline type="rss" text="Dup 3" xmlUrl="https://dup.example/feed.xml" category="three" />`);
    outlines.push(`<outline type="rss" text="Keep" xmlUrl="https://keep.example/feed.xml" />`);
    outlines.push(`<outline type="rss" text="Update" xmlUrl="https://update.example/feed.xml" category="newtag" />`);
    outlines.push(`<outline type="rss" text="Disabled" xmlUrl="https://disabled.example/feed.xml" />`);
    for (let i = 0; i < 9; i++) outlines.push(`<outline type="rss" text="Unknown ${i}" xmlUrl="https://unknown-${i}.example/feed.xml" />`);

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0"><body>
${outlines.join('\n')}
</body></opml>`;

    let result!: Awaited<ReturnType<typeof importOpmlForUser>>;
    const queries = await captureQueries(async () => {
      result = await importOpmlForUser(u!.id, xml, { suggestUnmatched: true });
    });

    expect(result).toEqual({ ok: true, matchedCount: 190, unmatchedCount: 10, suggestedCount: 10 });

    const subs = await listSubscriptions(u!.id);
    expect(subs).toHaveLength(188);
    const subsByKey = new Map(subs.map((s) => [s.sourceKey, s]));
    expect(subsByKey.get('feed-dup')).toMatchObject({ tags: ['three'], displayMode: 'teaser', pushEnabled: true });
    expect(subsByKey.get('feed-keep')).toMatchObject({ tags: ['keep'], displayMode: 'headline', pushEnabled: false });
    expect(subsByKey.get('feed-update')).toMatchObject({ tags: ['newtag'], displayMode: 'headline', pushEnabled: false });
    expect(subsByKey.get('feed-new-0')).toMatchObject({ tags: ['a'], displayMode: 'teaser', pushEnabled: true });
    expect(subsByKey.get('feed-plain-0')).toMatchObject({ tags: [], displayMode: 'teaser', pushEnabled: true });

    const suggestions = await listUserSuggestions(u!.id);
    expect(suggestions).toHaveLength(10);

    // Two batched writes (tagged upsert + untagged insert) regardless of 200 outlines.
    expect(subscriptionStatements(queries)).toHaveLength(2);
  });

  it('issues a constant number of subscription statements independent of outline count, including no matches and empty input', async () => {
    const [u] = await db
      .insert(userTable)
      .values({ id: 'opml-qc', name: 'Reader', email: 'qc@example.com', emailVerified: true })
      .returning();
    await db.insert(sources).values([
      { key: 'qc-a', name: 'A', url: 'https://qc-a.example/feed.xml' },
      { key: 'qc-b', name: 'B', url: 'https://qc-b.example/feed.xml' },
    ]);

    const small = await captureQueries(() =>
      importOpmlForUser(
        u!.id,
        `<opml version="2.0"><body>
  <outline type="rss" text="A" xmlUrl="https://qc-a.example/feed.xml" category="x" />
  <outline type="rss" text="B" xmlUrl="https://qc-b.example/feed.xml" />
</body></opml>`,
      ),
    );
    expect(subscriptionStatements(small)).toHaveLength(2);

    const noMatch = await captureQueries(() =>
      importOpmlForUser(
        u!.id,
        `<opml version="2.0"><body>
  <outline type="rss" text="X" xmlUrl="https://nope.example/feed.xml" />
</body></opml>`,
      ),
    );
    expect(subscriptionStatements(noMatch)).toHaveLength(0);

    const empty = await captureQueries(() => importOpmlForUser(u!.id, '<opml version="2.0"><body></body></opml>'));
    expect(subscriptionStatements(empty)).toHaveLength(0);
  });
});
