import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, db } from '@/server/db';
import { sources, subscriptions, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';

const requireUser = vi.fn();
const revalidatePath = vi.fn();
vi.mock('@/server/auth/guard', () => ({ requireUser: () => requireUser() }));
vi.mock('next/cache', () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
const runSource = vi.fn();
vi.mock('@/server/sources/scrape', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/sources/scrape')>()),
  runSource: (...args: unknown[]) => runSource(...args),
}));

const { refreshSourceAction } = await import('./refresh-actions');

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe('refresh source action', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    requireUser.mockReset();
    runSource.mockReset();
  });
  afterAll(async () => {
    await closeDb();
  });

  async function setup() {
    const userId = randomUUID();
    await db.insert(user).values({
      id: userId,
      name: 'User',
      email: `${userId}@example.test`,
      emailVerified: true,
    });
    const [src] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk' })
      .returning();
    await db.insert(subscriptions).values({ userId, sourceId: src!.id });
    requireUser.mockResolvedValue({ id: userId });
    return src!;
  }

  it('returns ok for a successful run', async () => {
    const src = await setup();
    runSource.mockResolvedValue({ sourceId: src.id, status: 'ok', itemCount: 1, newCount: 1, error: null });
    expect(await refreshSourceAction(form({ sourceId: src.id }))).toEqual({ ok: true });
  });

  it('returns a nonfatal already_running result for a skipped run', async () => {
    const src = await setup();
    runSource.mockResolvedValue({
      sourceId: src.id,
      status: 'skipped',
      itemCount: 0,
      newCount: 0,
      error: 'already running',
    });
    expect(await refreshSourceAction(form({ sourceId: src.id }))).toEqual({
      ok: false,
      error: 'already_running',
    });
  });

  it('returns failed for a failed run', async () => {
    const src = await setup();
    runSource.mockResolvedValue({ sourceId: src.id, status: 'failed', itemCount: 0, newCount: 0, error: 'boom' });
    expect(await refreshSourceAction(form({ sourceId: src.id }))).toEqual({ ok: false, error: 'failed' });
  });
});
