import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';

const requireUser = vi.fn();
vi.mock('@/server/auth/guard', () => ({ requireUser: () => requireUser() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const { setAppearanceAction } = await import('./actions');

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe('settings actions', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    requireUser.mockReset();
    await db.insert(user).values({ id: 'user-1', name: 'Test', email: 'settings@example.test' });
    requireUser.mockResolvedValue({ id: 'user-1', name: 'Test', role: 'user' });
  });
  afterAll(async () => {
    await closeDb();
  });

  it('persists a valid appearance choice on the user row', async () => {
    await setAppearanceAction(form({ theme: 'ravn', mode: 'light' }));
    const [row] = await db.select().from(user).where(eq(user.id, 'user-1'));
    expect(row!.theme).toBe('ravn');
    expect(row!.themeMode).toBe('light');
  });

  it('rejects invalid theme and mode values', async () => {
    await expect(setAppearanceAction(form({ theme: 'neon', mode: 'dark' }))).rejects.toThrow('invalid_appearance');
    await expect(setAppearanceAction(form({ theme: 'fjord', mode: 'blue' }))).rejects.toThrow('invalid_appearance');
    const [row] = await db.select().from(user).where(eq(user.id, 'user-1'));
    expect(row!.theme).toBe('fjord');
  });

  it('propagates the guard when there is no session', async () => {
    requireUser.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(setAppearanceAction(form({ theme: 'fjord', mode: 'dark' }))).rejects.toThrow('NEXT_REDIRECT');
  });
});
