import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/auth-schema';
import { sources, subscriptions } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import {
  approveSuggestionAndCreateSource,
  createSuggestion,
  listSuggestionsForAdmin,
  listUserSuggestions,
  reviewSuggestion,
} from './service';

async function makeUser(email: string, role: 'user' | 'admin' = 'user') {
  const id = randomUUID();
  await db.insert(user).values({
    id,
    name: role,
    email,
    emailVerified: true,
    role,
  });
  return id;
}

describe('source suggestions', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('creates a suggestion, rejects duplicates and invalid URLs', async () => {
    const userId = await makeUser('suggest@example.test');
    const first = await createSuggestion(userId, { name: 'Example', url: 'https://Example.com/feed/?utm_source=x', note: 'Nice' });
    expect('ok' in first).toBe(true);
    expect(await createSuggestion(userId, { name: 'Example', url: 'https://example.com/feed', note: '' })).toEqual({ error: 'duplicate' });
    expect(await createSuggestion(userId, { name: 'Bad', url: 'ftp://example.com', note: '' })).toEqual({ error: 'invalid_input' });
    const own = await listUserSuggestions(userId);
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ name: 'Example', url: 'https://example.com/feed', status: 'pending', note: 'Nice' });
  });

  it('lets an admin review a suggestion and stores the note', async () => {
    const userId = await makeUser('suggest2@example.test');
    const adminId = await makeUser('admin-suggest@example.test', 'admin');
    const created = await createSuggestion(userId, { name: 'Feed', url: 'https://feed.example/', note: '' });
    if (!('ok' in created)) throw new Error('create failed');
    const rows = await listSuggestionsForAdmin();
    expect(rows[0]).toMatchObject({ id: created.id, userEmail: 'suggest2@example.test' });
    expect(await reviewSuggestion(created.id, adminId, 'done', 'Added as RSS source')).toBe(true);
    const [updated] = await listSuggestionsForAdmin();
    expect(updated).toMatchObject({ status: 'done', adminNote: 'Added as RSS source' });
    expect(updated?.reviewedAt).toBeTruthy();

    await reviewSuggestion(created.id, adminId, 'denied', 'x'.repeat(650));
    const [capped] = await listSuggestionsForAdmin();
    expect(capped?.adminNote?.length).toBeLessThanOrEqual(500);
  });

  it('approves a suggestion into a custom RSS source with slug collision suffixing and auto-subscribes the user', async () => {
    const userId = await makeUser('suggest3@example.test');
    const adminId = await makeUser('admin-suggest2@example.test', 'admin');
    await db.insert(sources).values({
      key: 'example-blog',
      name: 'Existing Example Blog',
      url: 'https://existing.example/rss.xml',
      kind: 'rss',
    });

    const created = await createSuggestion(userId, {
      name: 'Example Blog',
      url: 'https://example.com/feed.xml',
      note: 'Great feed',
    });
    if (!('ok' in created)) throw new Error('create failed');

    const approved = await approveSuggestionAndCreateSource(created.id, adminId, {
      adminNote: 'Approved!',
      lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    });
    expect(approved).toMatchObject({ ok: true, sourceKey: 'example-blog-2' });

    const allSources = await db.select().from(sources);
    expect(allSources.some((s) => s.key === 'example-blog-2' && s.kind === 'rss')).toBe(true);

    const subs = await db.select().from(subscriptions);
    expect(subs).toHaveLength(1);
    expect(subs[0]?.userId).toBe(userId);

    const [updated] = await listSuggestionsForAdmin();
    expect(updated).toMatchObject({ id: created.id, status: 'done', adminNote: 'Approved!' });
  });
});
