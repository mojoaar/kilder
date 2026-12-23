import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { apiTokens, feedTokens, session, sources, subscriptions, user } from '@/server/db/schema';
import { getSettings } from '@/server/settings/service';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';

const requireAdmin = vi.fn();
const revalidatePath = vi.fn();
vi.mock('@/server/auth/guard', () => ({ requireAdmin: () => requireAdmin() }));
vi.mock('next/cache', () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
vi.mock('@/server/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
const runSource = vi.fn();
const sendEmail = vi.fn();
vi.mock('@/server/email/send', () => ({ sendEmail: (...args: unknown[]) => sendEmail(...args) }));
vi.mock('@/server/sources/scrape', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/sources/scrape')>()),
  runSource: (...args: unknown[]) => runSource(...args),
}));

const {
  runSourceAction,
  setRoleAction,
  setSourceEnabledAction,
  updateSettingsAction,
  sendTestEmailAction,
  setUserBannedAction,
  revokeUserSessionsAction,
  deleteUserAction,
  createRssSourceAction,
  updateSourceAction,
  deleteSourceAction,
  setAllSourcesEnabledAction,
  updateUserAction,
} = await import('./actions');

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

    // Resend API key can be stored, preserved on blank submit, and cleared via clearResendApiKey.
    expect(await updateSettingsAction(form({ ...base, resendApiKey: 're_secret_123' }))).toEqual({ ok: true });
    expect((await getSettings()).resendApiKey).toBe('re_secret_123');
    expect(await updateSettingsAction(form({ ...base, resendApiKey: '' }))).toEqual({ ok: true });
    expect((await getSettings()).resendApiKey).toBe('re_secret_123');
    expect(await updateSettingsAction(form({ ...base, resendApiKey: '', clearResendApiKey: 'true' }))).toEqual({ ok: true });
    expect((await getSettings()).resendApiKey).toBe('');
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

  it('reports a skipped run as a nonfatal already-running result', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    const [source] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk' })
      .returning();
    runSource.mockResolvedValue({
      sourceId: source!.id,
      status: 'skipped',
      itemCount: 0,
      newCount: 0,
      error: 'already running',
    });
    expect(await runSourceAction(form({ sourceId: source!.id }))).toEqual({
      ok: false,
      error: 'already running',
    });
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
    expect(await sendTestEmailAction(form({ to: 'owner@example.test' }))).toEqual({ error: 'send_failed' });
  });

  it('bans, unbans, revokes sessions and deletes users with guards', async () => {
    const admin = await makeUser('admin');
    const target = await makeUser('user');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    await db.insert(session).values({
      id: randomUUID(),
      token: randomUUID(),
      userId: target,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(await setUserBannedAction(form({ targetUserId: target, banned: 'true' }))).toEqual({ ok: true });
    let [row] = await db.select().from(user).where(eq(user.id, target));
    expect(row!.banned).toBe(true);
    expect(await db.select().from(session).where(eq(session.userId, target))).toHaveLength(0);
    expect(await setUserBannedAction(form({ targetUserId: target, banned: 'false' }))).toEqual({ ok: true });
    [row] = await db.select().from(user).where(eq(user.id, target));
    expect(row!.banned).toBe(false);

    await db.insert(session).values({
      id: randomUUID(),
      token: randomUUID(),
      userId: target,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    expect(await revokeUserSessionsAction(form({ targetUserId: target }))).toEqual({ ok: true });
    expect(await db.select().from(session).where(eq(session.userId, target))).toHaveLength(0);

    expect(await setUserBannedAction(form({ targetUserId: admin, banned: 'true' }))).toEqual({ error: 'self' });
    expect(await deleteUserAction(form({ targetUserId: admin }))).toEqual({ error: 'self' });
    const onlyAdmin = await makeUser('admin');
    await db.delete(user).where(eq(user.id, admin));
    requireAdmin.mockResolvedValue({ id: onlyAdmin, role: 'admin' });
    expect(await deleteUserAction(form({ targetUserId: onlyAdmin }))).toEqual({ error: 'self' });
    const otherAdmin = await makeUser('admin');
    await db.delete(user).where(eq(user.id, onlyAdmin));
    requireAdmin.mockResolvedValue({ id: otherAdmin, role: 'admin' });
    expect(await deleteUserAction(form({ targetUserId: otherAdmin }))).toEqual({ error: 'self' });

    const [src] = await db.insert(sources).values({ key: 'dr', name: 'DR', url: 'https://dr.dk' }).returning();
    await db.insert(subscriptions).values({ userId: target, sourceId: src!.id });
    await db.insert(apiTokens).values({ userId: target, name: 'T', tokenHash: 'h', prefix: 'p', scopes: ['read:me'] });
    await db.insert(feedTokens).values({ userId: target, version: 0 });
    expect(await deleteUserAction(form({ targetUserId: target }))).toEqual({ ok: true });
    expect(await db.select().from(user).where(eq(user.id, target))).toHaveLength(0);
    expect(await db.select().from(subscriptions)).toHaveLength(0);
    expect(await db.select().from(apiTokens)).toHaveLength(0);
    expect(await db.select().from(feedTokens)).toHaveLength(0);
  });

  it('refuses to ban or delete the last admin', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: 'actor-admin', role: 'admin' });
    await db.insert(user).values({ id: 'actor-admin', name: 'Actor', email: 'actor@example.test', role: 'admin' });
    await db.delete(user).where(eq(user.id, admin));
    expect(await setUserBannedAction(form({ targetUserId: 'actor-admin', banned: 'true' }))).toEqual({ error: 'self' });
    const sole = await makeUser('admin');
    await db.delete(user).where(eq(user.id, 'actor-admin'));
    const actor = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: actor, role: 'admin' });
    expect(await setUserBannedAction(form({ targetUserId: sole, banned: 'true' }))).toEqual({ ok: true });
    await db.update(user).set({ banned: false }).where(eq(user.id, sole));
    await db.delete(user).where(eq(user.id, actor));
    const other = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: other, role: 'admin' });
    expect(await deleteUserAction(form({ targetUserId: sole }))).toEqual({ ok: true });
  });

  it('creates, updates and deletes RSS sources with retention overrides', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    expect(
      await createRssSourceAction(
        form({ name: 'My Feed', url: 'https://example.com/rss', homeUrl: '', retentionDays: '3', retentionMaxItems: '10' }),
      ),
    ).toEqual({ ok: true });
    const [created] = await db.select().from(sources).where(eq(sources.key, 'my-feed'));
    expect(created).toMatchObject({ kind: 'rss', url: 'https://example.com/rss', retentionDays: 3, retentionMaxItems: 10 });
    expect(await createRssSourceAction(form({ name: 'Bad', url: 'ftp://example.com/rss' }))).toEqual({ error: 'invalid_input' });
    expect(await createRssSourceAction(form({ name: 'Loopback', url: 'http://127.0.0.1:8080/rss' }))).toEqual({ error: 'invalid_input' });
    expect(await createRssSourceAction(form({ name: 'Local', url: 'http://localhost/rss' }))).toEqual({ error: 'invalid_input' });

    expect(await updateSourceAction(form({ sourceId: created!.id, url: 'https://' }))).toEqual({ error: 'invalid_input' });
    expect(await updateSourceAction(form({ sourceId: created!.id, url: 'http://127.0.0.1/rss' }))).toEqual({ error: 'invalid_input' });
    expect(await updateSourceAction(form({ sourceId: created!.id, homeUrl: 'http://localhost/' }))).toEqual({ error: 'invalid_input' });

    revalidatePath.mockClear();
    expect(
      await updateSourceAction(form({ sourceId: created!.id, retentionDays: '5', retentionMaxItems: '20' })),
    ).toEqual({ ok: true });
    expect(revalidatePath).toHaveBeenCalledWith('/[locale]/admin', 'page');
    expect(revalidatePath).toHaveBeenCalledWith('/[locale]/admin/sources', 'page');
    expect(revalidatePath).toHaveBeenCalledWith('/[locale]/admin/users', 'page');
    expect(revalidatePath).toHaveBeenCalledWith('/[locale]/admin/suggestions', 'page');
    const [updated] = await db.select().from(sources).where(eq(sources.id, created!.id));
    expect(updated).toMatchObject({ retentionDays: 5, retentionMaxItems: 20 });

    const [builtin] = await db.insert(sources).values({ key: 'dr', name: 'DR', url: 'https://dr.dk' }).returning();
    expect(await deleteSourceAction(form({ sourceId: builtin!.id }))).toEqual({ error: 'builtin_source' });
    expect(await deleteSourceAction(form({ sourceId: created!.id }))).toEqual({ ok: true });
    expect(await db.select().from(sources).where(eq(sources.id, created!.id))).toHaveLength(0);
  });

  it('toggles all sources and a single source', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    await db.insert(sources).values([
      { key: 'a', name: 'A', url: 'https://a.example' },
      { key: 'b', name: 'B', url: 'https://b.example' },
    ]);
    expect(await setAllSourcesEnabledAction(form({ enabled: 'false' }))).toEqual({ ok: true });
    expect((await db.select().from(sources)).every((row) => !row.enabled)).toBe(true);
    expect(await setAllSourcesEnabledAction(form({ enabled: 'true' }))).toEqual({ ok: true });
    expect((await db.select().from(sources)).every((row) => row.enabled)).toBe(true);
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

  it('updates a user display name and clears an existing avatar', async () => {
    const admin = await makeUser('admin');
    const target = await makeUser('user');
    await db.update(user).set({ image: `/api/avatar/${target}?v=1` }).where(eq(user.id, target));
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });

    expect(await updateUserAction(form({ targetUserId: target, name: '' }))).toEqual({ error: 'invalid_input' });
    expect(
      await updateUserAction(form({ targetUserId: target, name: 'Renamed User', removeAvatar: 'true' })),
    ).toEqual({ ok: true });
    const [updated] = await db.select().from(user).where(eq(user.id, target));
    expect(updated!.name).toBe('Renamed User');
    expect(updated!.image).toBeNull();
  });
});
