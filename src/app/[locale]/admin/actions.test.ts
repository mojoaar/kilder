import dc from 'node:diagnostics_channel';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { apiTokens, feedTokens, items, session, sources, subscriptions, user, userItemStates } from '@/server/db/schema';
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

const deleteMedia = vi.fn();
vi.mock('@/server/media/store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/media/store')>()),
  deleteMedia: (...args: unknown[]) => deleteMedia(...args),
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

// Independent probe connections (separate pool) so a test can hold a source's advisory lock on
// a different backend than the one the app pool reserves for `withDbLock`.
const probes: ReturnType<typeof postgres>[] = [];
function probe(): ReturnType<typeof postgres> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  probes.push(sql);
  return sql;
}

/** Captures row counts returned by each `delete ... returning "image_key"` statement in `fn`. */
async function observeDeleteBatchSizes(fn: () => Promise<unknown>): Promise<number[]> {
  const channel = dc.tracingChannel('postgres:query');
  const sizes: number[] = [];
  const onEnd = (msg: unknown) => {
    const m = msg as { query?: unknown; result?: unknown } | null;
    if (typeof m?.query === 'string' && m.query.includes('image_key') && m.query.startsWith('delete')) {
      if (Array.isArray(m.result)) sizes.push(m.result.length);
    }
  };
  channel.asyncEnd.subscribe(onEnd);
  try {
    await fn();
  } finally {
    channel.asyncEnd.unsubscribe(onEnd);
  }
  return sizes;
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
    deleteMedia.mockReset();
  });
  afterAll(async () => {
    await Promise.allSettled(probes.map((p) => p.end({ timeout: 2 })));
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

  it('saves and clears Turnstile settings only when valid', async () => {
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

    // Enabling without keys is rejected.
    expect(await updateSettingsAction(form({ ...base, turnstileEnabled: 'true' }))).toEqual({
      error: 'invalid_input',
    });
    expect((await getSettings()).turnstileEnabled).toBe(false);

    // Keys can be saved while disabled.
    expect(
      await updateSettingsAction(
        form({ ...base, turnstileSiteKey: ' site-key ', turnstileSecretKey: 'secret-key' }),
      ),
    ).toEqual({ ok: true });
    expect(await getSettings()).toMatchObject({
      turnstileEnabled: false,
      turnstileSiteKey: 'site-key',
      turnstileSecretKey: 'secret-key',
    });

    // Enabling works with the stored secret and a submitted site key.
    expect(
      await updateSettingsAction(
        form({ ...base, turnstileEnabled: 'true', turnstileSiteKey: 'site-key', turnstileSecretKey: '' }),
      ),
    ).toEqual({ ok: true });
    expect(await getSettings()).toMatchObject({
      turnstileEnabled: true,
      turnstileSiteKey: 'site-key',
      turnstileSecretKey: 'secret-key',
    });

    // A save omitting the checkbox field, such as a stale form, preserves the enabled state.
    expect(await updateSettingsAction(form({ ...base, siteName: 'Unrelated' }))).toEqual({ ok: true });
    expect((await getSettings()).turnstileEnabled).toBe(true);

    // Clearing the secret while enabled is rejected.
    expect(
      await updateSettingsAction(
        form({ ...base, turnstileEnabled: 'true', turnstileSiteKey: 'site-key', clearTurnstileSecretKey: 'true' }),
      ),
    ).toEqual({ error: 'invalid_input' });
    expect((await getSettings()).turnstileSecretKey).toBe('secret-key');

    // Enabling with an empty site key is rejected.
    expect(
      await updateSettingsAction(
        form({ ...base, turnstileEnabled: 'true', turnstileSiteKey: '', turnstileSecretKey: 'new-secret' }),
      ),
    ).toEqual({ error: 'invalid_input' });

    // Disabling first allows clearing the secret.
    expect(
      await updateSettingsAction(
        form({ ...base, turnstileEnabled: 'false', turnstileSiteKey: 'site-key', clearTurnstileSecretKey: 'true' }),
      ),
    ).toEqual({ ok: true });
    expect(await getSettings()).toMatchObject({ turnstileEnabled: false, turnstileSecretKey: '' });
  });

  it('preserves the seasonal effects checkbox across checked, unchecked, and unrelated saves', async () => {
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
    const withSeasonal = (...values: string[]) => {
      const data = form(base);
      for (const value of values) data.append('seasonalEffects', value);
      return data;
    };

    // Hidden false alone disables.
    expect(await updateSettingsAction(withSeasonal('false'))).toEqual({ ok: true });
    expect((await getSettings()).seasonalEffects).toBe(false);

    // Hidden false followed by checked true: the last supplied value wins.
    expect(await updateSettingsAction(withSeasonal('false', 'true'))).toEqual({ ok: true });
    expect((await getSettings()).seasonalEffects).toBe(true);

    // Saving an unrelated setting without the field keeps it enabled.
    expect(await updateSettingsAction(form({ ...base, siteName: 'Unrelated' }))).toEqual({ ok: true });
    expect((await getSettings()).seasonalEffects).toBe(true);

    // Hidden false alone disables again; an absent field keeps it disabled.
    expect(await updateSettingsAction(withSeasonal('false'))).toEqual({ ok: true });
    expect((await getSettings()).seasonalEffects).toBe(false);
    expect(await updateSettingsAction(form({ ...base, siteName: 'Still off' }))).toEqual({ ok: true });
    expect((await getSettings()).seasonalEffects).toBe(false);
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
    expect(await deleteSourceAction(form({ sourceId: randomUUID() }))).toEqual({ error: 'not_found' });
    expect(await deleteSourceAction(form({ sourceId: builtin!.id }))).toEqual({ error: 'builtin_source' });
    expect(await deleteSourceAction(form({ sourceId: created!.id }))).toEqual({ ok: true });
    expect(await db.select().from(sources).where(eq(sources.id, created!.id))).toHaveLength(0);
  });

  it('deletes a large source in bounded batches and cleans media per committed batch', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    const [source] = await db
      .insert(sources)
      .values({ key: 'big-feed', name: 'Big Feed', url: 'https://big.example/rss', kind: 'rss' })
      .returning();
    const subscriber = await makeUser('user');
    await db.insert(subscriptions).values({ userId: subscriber, sourceId: source!.id });

    const total = 1201;
    const rows = Array.from({ length: total }, (_, i) => ({
      sourceId: source!.id,
      title: `Item ${i}`,
      url: `https://big.example/${i}`,
      canonicalUrl: `https://big.example/${i}`,
      imageKey: i % 2 === 0 ? `${randomUUID()}.webp` : null,
    }));
    await db.insert(items).values(rows);
    const validKeys = rows.filter((r) => r.imageKey).map((r) => r.imageKey as string);
    // A saved item state must cascade with its item across the batched deletes.
    const [first] = await db.select({ id: items.id }).from(items).where(eq(items.sourceId, source!.id)).limit(1);
    await db.insert(userItemStates).values({ userId: subscriber, itemId: first!.id, savedAt: new Date() });

    let result: unknown;
    const sizes = await observeDeleteBatchSizes(async () => {
      result = await deleteSourceAction(form({ sourceId: source!.id }));
    });

    expect(result).toEqual({ ok: true });
    // >2 batches (1201 / 500) all stay within the bound and never select all keys at once.
    expect(sizes.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(500);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(total);
    expect(await db.select().from(items).where(eq(items.sourceId, source!.id))).toHaveLength(0);
    expect(await db.select().from(sources).where(eq(sources.id, source!.id))).toHaveLength(0);
    expect(await db.select().from(subscriptions).where(eq(subscriptions.sourceId, source!.id))).toHaveLength(0);
    expect(await db.select().from(userItemStates)).toHaveLength(0);
    expect(deleteMedia.mock.calls.map((c) => c[0] as string).sort()).toEqual([...validKeys].sort());
  });

  it('skips null image keys and survives a media cleanup failure', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    const [source] = await db
      .insert(sources)
      .values({ key: 'mixed', name: 'Mixed', url: 'https://mixed.example/rss', kind: 'rss' })
      .returning();

    const [a, , c] = await db
      .insert(items)
      .values([
        { sourceId: source!.id, title: 'A', url: 'https://mixed.example/a', canonicalUrl: 'https://mixed.example/a', imageKey: `${randomUUID()}.webp` },
        { sourceId: source!.id, title: 'B', url: 'https://mixed.example/b', canonicalUrl: 'https://mixed.example/b', imageKey: null },
        { sourceId: source!.id, title: 'C', url: 'https://mixed.example/c', canonicalUrl: 'https://mixed.example/c', imageKey: `${randomUUID()}.webp` },
      ])
      .returning({ imageKey: items.imageKey });

    // The first unlink throws; the remaining key must still be cleaned and the source deleted.
    deleteMedia.mockRejectedValueOnce(new Error('unlink boom'));

    expect(await deleteSourceAction(form({ sourceId: source!.id }))).toEqual({ ok: true });

    expect(await db.select().from(items).where(eq(items.sourceId, source!.id))).toHaveLength(0);
    expect(await db.select().from(sources).where(eq(sources.id, source!.id))).toHaveLength(0);
    // Only non-null keys reach deleteMedia; the null key is skipped by the action.
    expect(deleteMedia.mock.calls.map((c) => c[0] as string).sort()).toEqual([a!.imageKey, c!.imageKey].sort());
  });

  it('refuses to delete beneath a held scrape lock, then deletes once it is released', async () => {
    const admin = await makeUser('admin');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });
    const [source] = await db
      .insert(sources)
      .values({ key: 'locked', name: 'Locked', url: 'https://locked.example/rss', kind: 'rss' })
      .returning();
    await db.insert(items).values({
      sourceId: source!.id,
      title: 'X',
      url: 'https://locked.example/1',
      canonicalUrl: 'https://locked.example/1',
    });

    const sql = probe();
    const [locked] = await sql.unsafe<{ ok: boolean }[]>(
      `select pg_try_advisory_lock(hashtextextended($1, 0)) as ok`,
      [`scrape:${source!.id}`],
    );
    expect(locked!.ok).toBe(true);

    expect(await deleteSourceAction(form({ sourceId: source!.id }))).toEqual({ error: 'source_busy' });
    // Nothing was deleted beneath the live holder.
    expect(await db.select().from(items).where(eq(items.sourceId, source!.id))).toHaveLength(1);
    expect(await db.select().from(sources).where(eq(sources.id, source!.id))).toHaveLength(1);
    expect(deleteMedia).not.toHaveBeenCalled();

    await sql.unsafe(`select pg_advisory_unlock(hashtextextended($1, 0))`, [`scrape:${source!.id}`]);
    expect(await deleteSourceAction(form({ sourceId: source!.id }))).toEqual({ ok: true });
    expect(await db.select().from(sources).where(eq(sources.id, source!.id))).toHaveLength(0);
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

  it('rejects an avatar over the 5 MiB cap without saving it', async () => {
    const admin = await makeUser('admin');
    const target = await makeUser('user');
    requireAdmin.mockResolvedValue({ id: admin, role: 'admin' });

    const data = form({ targetUserId: target, name: 'With Oversized Avatar' });
    data.set('avatar', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'over.png', { type: 'image/png' }));

    expect(await updateUserAction(data)).toEqual({ error: 'invalid_file' });
    const [row] = await db.select().from(user).where(eq(user.id, target));
    expect(row!.image).toBeNull();
  });
});
