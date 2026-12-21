import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { items, sources } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { GET } from './route';

function ctx(key: string) {
  return { params: Promise.resolve({ key }) };
}

describe('GET /api/media/[key]', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('returns 404 for invalid keys', async () => {
    const res = await GET(new Request('http://localhost/api/media/x'), ctx('../etc/passwd'));
    expect(res.status).toBe(404);
  });
  it('returns 404 for missing media and clears the dangling image key', async () => {
    const key = '99999999-9999-9999-9999-999999999999.webp';
    const [source] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk' })
      .returning();
    const [row] = await db
      .insert(items)
      .values({
        sourceId: source!.id,
        title: 'Broken image',
        url: 'https://dr.dk/1',
        canonicalUrl: 'https://dr.dk/1',
        imageKey: key,
      })
      .returning();
    const res = await GET(new Request('http://localhost/api/media/x'), ctx(key));
    expect(res.status).toBe(404);
    const [after] = await db.select().from(items).where(eq(items.id, row!.id));
    expect(after!.imageKey).toBeNull();
  });
});
