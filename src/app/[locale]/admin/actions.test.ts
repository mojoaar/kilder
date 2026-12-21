import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/schema';
import { sources } from '@/server/db/schema';
import { getSettings } from '@/server/settings/service';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';

const requireAdmin = vi.fn();
vi.mock('@/server/auth/guard', () => ({ requireAdmin: () => requireAdmin() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const runSource = vi.fn();
const sendEmail = vi.fn();
vi.mock('@/server/email/send', () => ({ sendEmail: (...args: unknown[]) => sendEmail(...args) }));
vi.mock('@/server/sources/scrape', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/sources/scrape')>()),
  runSource: (...args: unknown[]) => runSource(...args),
}));

const { runSourceAction, setRoleAction, setSourceEnabledAction, updateSettingsAction, sendTestEmailAction } = await import(
  './actions'
);

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

async function makeUser(role: 'user' | 'admin') {
  const id = randomUUID();
  await db.insert(user).values({
    id,
    name: role,
    email: `${role}-${id}@example.test`,
    emailVerified: true,
    role,
  });
  return id;
}

describe('admin actions', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    requireAdmin.mockReset();
    runSource.mockReset();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('propagates the guard for non-admins', async () => {
    requireAdmin.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(setSourceEnabledAction(form({ sourceId: randomUUID(), enabled: 'false' }))).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(runSource).not.toHaveBeenCalled();
  });

  it('refuses to demote the last admin', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    const result = await setRoleAction(form({ targetUserId: admin, role: 'user' }));
    expect(result).toEqual({ error: 'last_admin' });
    const [row] = await db.select().from(user).where(eq(user.id, admin));
    expect(row!.role).toBe('admin');
  });

  it('lets an admin promote another user', async () => {
    const admin = await makeUser('admin');
    const target = await makeUser('user');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    expect(await setRoleAction(form({ targetUserId: target, role: 'admin' }))).toEqual({ ok: true });
    const [row] = await db.select().from(user).where(eq(user.id, target));
    expect(row!.role).toBe('admin');
  });

  it('persists a valid settings update and rejects invalid input', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    const result = await updateSettingsAction(
      form({
        siteName: 'Nyheder',
        registrationOpen: 'true',
        scrapeIntervalMinutes: '15',
        retentionDays: '14',
        retentionMaxItems: '80',
        defaultTheme: 'ravn',
      }),
    );
    expect(result).toEqual({ ok: true });
    expect(await getSettings()).toMatchObject({
      siteName: 'Nyheder',
      registrationOpen: true,
      scrapeIntervalMinutes: 15,
      retentionDays: 14,
      retentionMaxItems: 80,
      defaultTheme: 'ravn',
    });

    const invalid = await updateSettingsAction(
      form({
        siteName: '',
        registrationOpen: 'true',
        scrapeIntervalMinutes: '0',
        retentionDays: '14',
        retentionMaxItems: '80',
        defaultTheme: 'neon',
      }),
    );
    expect(invalid).toEqual({ error: 'invalid_input' });
    expect((await getSettings()).siteName).toBe('Nyheder');
  });

  it('persists the showTags toggle both ways', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    const base = {
      siteName: 'Nyheder',
      registrationOpen: 'true',
      scrapeIntervalMinutes: '15',
      retentionDays: '14',
      retentionMaxItems: '80',
      defaultTheme: 'ravn',
    };
    expect(await updateSettingsAction(form({ ...base, showTags: 'true' }))).toEqual({ ok: true });
    expect((await getSettings()).showTags).toBe(true);
    // An unchecked checkbox is not submitted at all.
    expect(await updateSettingsAction(form(base))).toEqual({ ok: true });
    expect((await getSettings()).showTags).toBe(false);
  });

  it('runs a source on demand and reports the result', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    const [source] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk' })
      .returning();
    runSource.mockResolvedValue({ sourceId: source!.id, status: 'ok', itemCount: 5, newCount: 2, error: null });
    expect(await runSourceAction(form({ sourceId: source!.id }))).toEqual({ ok: true });
    expect(runSource).toHaveBeenCalledWith(source!.id);
  });

  it('sends a test email and validates the recipient', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    expect(await sendTestEmailAction(form({ to: 'not-an-email' }))).toEqual({ error: 'invalid_email' });
    sendEmail.mockResolvedValueOnce(undefined);
    expect(await sendTestEmailAction(form({ to: 'owner@example.test' }))).toEqual({ ok: true });
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'owner@example.test', subject: expect.stringContaining('Kilder') }),
    );
    sendEmail.mockRejectedValueOnce(new Error('provider said secret details'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await sendTestEmailAction(form({ to: 'owner@example.test' }))).toEqual({ error: 'send_failed' });
    spy.mockRestore();
  });

  it('toggles a source enabled flag', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    const [source] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk' })
      .returning();
    expect(await setSourceEnabledAction(form({ sourceId: source!.id, enabled: 'false' }))).toEqual({ ok: true });
    const [row] = await db.select().from(sources).where(eq(sources.id, source!.id));
    expect(row!.enabled).toBe(false);
  });
});
