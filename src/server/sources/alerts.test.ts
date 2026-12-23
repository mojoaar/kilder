import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { sources, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { latestMail, allMail } from '@/test/mail';
import { updateSettings } from '@/server/settings/service';
import { runSource } from './scrape';

const MAIL_DIR = path.resolve(process.env.MAIL_DIR ?? 'tmp/test-mail');
const emptyFetcher = async () => ({ text: '<html><body>nothing</body></html>', finalUrl: 'https://www.dr.dk/nyheder' });

describe('source failure alerts', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    rmSync(MAIL_DIR, { recursive: true, force: true });
    await db.insert(user).values([
      { id: 'admin-1', name: 'Admin', email: 'admin-alert@example.test', role: 'admin', emailVerified: true },
      { id: 'admin-banned', name: 'Banned Admin', email: 'banned-alert@example.test', role: 'admin', emailVerified: true, banned: true },
    ]);
    await db.insert(sources).values({ key: 'dr', name: 'DR', url: 'https://www.dr.dk/nyheder' });
  });
  afterAll(async () => {
    await closeDb();
  });

  it('emails admins only on the transition from healthy to failing', async () => {
    const [src] = await db.select().from(sources).where(eq(sources.key, 'dr'));
    await updateSettings({ failureAlerts: true });
    await runSource(src!.id, { fetcher: emptyFetcher });
    const first = allMail(MAIL_DIR);
    expect(first).toHaveLength(1);
    expect(first[0]!.subject).toContain('DR');
    expect(first[0]!.to).toBe('admin-alert@example.test');
    await runSource(src!.id, { fetcher: emptyFetcher });
    expect(allMail(MAIL_DIR)).toHaveLength(1);
  });

  it('sends nothing when failure alerts are disabled', async () => {
    const [src] = await db.select().from(sources).where(eq(sources.key, 'dr'));
    await runSource(src!.id, { fetcher: emptyFetcher });
    expect(() => latestMail(MAIL_DIR)).toThrow();
  });

  it('emails admins exactly once when a later pipeline stage fails the first time', async () => {
    const [src] = await db.select().from(sources).where(eq(sources.key, 'dr'));
    await updateSettings({ failureAlerts: true });
    const drFixture = readFileSync(path.join(__dirname, '__fixtures__/dr.html'), 'utf8');
    await runSource(src!.id, {
      fetcher: async () => ({ text: drFixture, finalUrl: 'https://www.dr.dk/nyheder' }),
      afterInsert: async () => {
        throw new Error('enrich boom');
      },
    });
    const mail = allMail(MAIL_DIR);
    expect(mail).toHaveLength(1);
    expect(mail[0]!.to).toBe('admin-alert@example.test');
  });
});
