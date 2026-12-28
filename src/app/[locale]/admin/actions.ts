'use server';

import { revalidatePath } from 'next/cache';
import { asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { requireAdmin } from '@/server/auth/guard';
import {
  createUserByAdmin,
  deleteUserByAdmin,
  revokeUserSessions,
  setUserBannedByAdmin,
  setUserRoleByAdmin,
  updateUserProfileByAdmin,
} from '@/server/auth/admin';
import { deleteAvatar, MAX_AVATAR_BYTES, saveAvatar } from '@/server/media/avatar';
import { db } from '@/server/db';
import { items, sources } from '@/server/db/schema';
import { withDbLock } from '@/server/db/locks';
import { deleteMedia } from '@/server/media/store';
import { user as userTable } from '@/server/db/auth-schema';
import { getSettings, settingsSchema, updateSettings } from '@/server/settings/service';
import { runSource } from '@/server/sources/scrape';
import { assertFetchableUrl } from '@/server/sources/fetch';
import { previewFeedUrl, type FeedPreviewResult } from '@/server/sources/preview';
import { sendEmail } from '@/server/email/send';
import { translate } from '@/i18n/messages';
import { toLocale } from '@/i18n/routing';
import { logger } from '@/server/logger';
import {
  approveSuggestionAndCreateSource,
  nextUniqueSourceKey,
  reviewSuggestion,
} from '@/server/suggestions/service';

type ActionResult = { ok: true } | { error: string };

const sourceIdSchema = z.uuid();
const userIdSchema = z.string().trim().min(1).max(64);
const roleSchema = z.enum(['admin', 'user']);

function revalidateAdmin() {
  revalidatePath('/[locale]/admin', 'page');
  revalidatePath('/[locale]/admin/sources', 'page');
  revalidatePath('/[locale]/admin/users', 'page');
  revalidatePath('/[locale]/admin/suggestions', 'page');
}

async function validatePublicHttpUrl(raw: string): Promise<string | null> {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  try {
    await assertFetchableUrl(parsed);
  } catch {
    return null;
  }
  return trimmed;
}

export async function runSourceAction(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const parsed = sourceIdSchema.safeParse(formData.get('sourceId'));
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const result = await runSource(parsed.data);
  revalidateAdmin();
  return result.status === 'ok' ? { ok: true } : { ok: false, error: result.error ?? 'failed' };
}

export async function setRoleAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const target = userIdSchema.safeParse(formData.get('targetUserId'));
  const role = roleSchema.safeParse(formData.get('role'));
  if (!target.success || !role.success) return { error: 'invalid_input' };
  try {
    await setUserRoleByAdmin(admin.id, target.data, role.data);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'last_admin' || message === 'not_found' || message === 'forbidden') return { error: message };
    throw error;
  }
  revalidateAdmin();
  return { ok: true };
}

export async function verifyUserAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const targetUserId = userIdSchema.safeParse(formData.get('targetUserId'));
  if (!targetUserId.success) return { error: 'invalid_input' };
  const updated = await db
    .update(userTable)
    .set({ emailVerified: true, updatedAt: new Date() })
    .where(eq(userTable.id, targetUserId.data))
    .returning({ id: userTable.id });
  if (updated.length === 0) return { error: 'not_found' };
  revalidateAdmin();
  return { ok: true };
}

function mapAdminError(error: unknown): ActionResult {
  const message = error instanceof Error ? error.message : '';
  if (['last_admin', 'not_found', 'forbidden', 'self'].includes(message)) return { error: message };
  throw error;
}

export async function setUserBannedAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const target = userIdSchema.safeParse(formData.get('targetUserId'));
  const banned = formData.get('banned');
  if (!target.success || (banned !== 'true' && banned !== 'false')) return { error: 'invalid_input' };
  try {
    await setUserBannedByAdmin(admin.id, target.data, banned === 'true');
  } catch (error) {
    return mapAdminError(error);
  }
  revalidateAdmin();
  return { ok: true };
}

export async function revokeUserSessionsAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const target = userIdSchema.safeParse(formData.get('targetUserId'));
  if (!target.success) return { error: 'invalid_input' };
  await revokeUserSessions(target.data);
  revalidateAdmin();
  return { ok: true };
}

export async function deleteUserAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const target = userIdSchema.safeParse(formData.get('targetUserId'));
  if (!target.success) return { error: 'invalid_input' };
  try {
    await deleteUserByAdmin(admin.id, target.data);
  } catch (error) {
    return mapAdminError(error);
  }
  await deleteAvatar(target.data);
  revalidateAdmin();
  return { ok: true };
}

export async function updateSettingsAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const registration = formData.get('registrationOpen');
  const showTagsRaw = formData.get('showTags');
  const pageSizeRaw = formData.get('pageSize');
  const current = await getSettings();
  const rawKey = formData.get('resendApiKey');
  const clearKey = formData.get('clearResendApiKey');
  const shouldClearKey = clearKey === 'true' || clearKey === 'on' || clearKey === '1';
  const rawTurnstileSiteKey = formData.get('turnstileSiteKey');
  const rawTurnstileSecretKey = formData.get('turnstileSecretKey');
  const clearTurnstileSecretKey = formData.get('clearTurnstileSecretKey');
  const shouldClearTurnstileSecret =
    clearTurnstileSecretKey === 'true' || clearTurnstileSecretKey === 'on' || clearTurnstileSecretKey === '1';
  const turnstileEnabledRaw = formData.getAll('turnstileEnabled').at(-1) ?? null;
  const feedMaxItemsRaw = formData.get('feedMaxItems');
  const failureAlertsRaw = formData.get('failureAlerts');
  const seasonalEffectsRaw = formData.getAll('seasonalEffects').at(-1) ?? null;
  const parsed = settingsSchema.safeParse({
    siteName: formData.get('siteName'),
    siteDescription: formData.get('siteDescription') || 'News from the sources you follow, in one place.',
    registrationOpen: registration === 'true' || registration === 'on' || registration === '1',
    scrapeIntervalMinutes: Number(formData.get('scrapeIntervalMinutes')),
    retentionDays: Number(formData.get('retentionDays')),
    retentionMaxItems: Number(formData.get('retentionMaxItems')),
    defaultTheme: formData.get('defaultTheme'),
    defaultWidth: formData.get('defaultWidth') ?? current.defaultWidth,
    showTags: showTagsRaw === 'true' || showTagsRaw === 'on' || showTagsRaw === '1',
    pageSize: pageSizeRaw === null ? 30 : Number(pageSizeRaw),
    emailTransport: formData.get('emailTransport') ?? current.emailTransport,
    emailFrom: formData.get('emailFrom') ?? current.emailFrom,
    resendApiKey: shouldClearKey
      ? ''
      : typeof rawKey === 'string' && rawKey.trim()
        ? rawKey.trim()
        : current.resendApiKey,
    turnstileEnabled:
      turnstileEnabledRaw === null
        ? current.turnstileEnabled
        : turnstileEnabledRaw === 'true' || turnstileEnabledRaw === 'on' || turnstileEnabledRaw === '1',
    turnstileSiteKey:
      typeof rawTurnstileSiteKey === 'string' ? rawTurnstileSiteKey.trim() : current.turnstileSiteKey,
    turnstileSecretKey: shouldClearTurnstileSecret
      ? ''
      : typeof rawTurnstileSecretKey === 'string' && rawTurnstileSecretKey.trim()
        ? rawTurnstileSecretKey.trim()
        : current.turnstileSecretKey,
    feedMaxItems: feedMaxItemsRaw === null ? current.feedMaxItems : Number(feedMaxItemsRaw),
    failureAlerts: failureAlertsRaw === 'true' || failureAlertsRaw === 'on' || failureAlertsRaw === '1',
    seasonalEffects:
      seasonalEffectsRaw === null
        ? current.seasonalEffects
        : seasonalEffectsRaw === 'true' || seasonalEffectsRaw === 'on' || seasonalEffectsRaw === '1',
  });
  if (!parsed.success) return { error: 'invalid_input' };
  if (parsed.data.turnstileEnabled && (!parsed.data.turnstileSiteKey || !parsed.data.turnstileSecretKey)) {
    return { error: 'invalid_input' };
  }
  await updateSettings(parsed.data);
  revalidatePath('/[locale]', 'layout');
  revalidateAdmin();
  return { ok: true };
}

const rssSourceSchema = z.object({
  name: z.string().trim().min(1).max(60),
  url: z.string().url().refine((u) => u.startsWith('http://') || u.startsWith('https://'), 'http(s) only'),
  homeUrl: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || v.startsWith('http://') || v.startsWith('https://'), 'http(s) only'),
  retentionDays: z.number().int().min(1).max(365).nullable(),
  retentionMaxItems: z.number().int().min(1).max(1000).nullable(),
});

function optionalNumber(value: FormDataEntryValue | null): number | null {
  if (value === null || String(value).trim() === '') return null;
  return Number(value);
}

export async function createRssSourceAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const parsed = rssSourceSchema.safeParse({
    name: formData.get('name'),
    url: formData.get('url'),
    homeUrl: formData.get('homeUrl') ?? undefined,
    retentionDays: optionalNumber(formData.get('retentionDays')),
    retentionMaxItems: optionalNumber(formData.get('retentionMaxItems')),
  });
  if (!parsed.success) return { error: 'invalid_input' };
  const safeUrl = await validatePublicHttpUrl(parsed.data.url);
  if (!safeUrl) return { error: 'invalid_input' };
  const safeHomeUrl = parsed.data.homeUrl ? await validatePublicHttpUrl(parsed.data.homeUrl) : undefined;
  if (parsed.data.homeUrl && !safeHomeUrl) return { error: 'invalid_input' };
  const key = await nextUniqueSourceKey(parsed.data.name);
  const [created] = await db
    .insert(sources)
    .values({
      key,
      name: parsed.data.name,
      url: safeUrl,
      homeUrl: safeHomeUrl ?? safeUrl,
      kind: 'rss',
      retentionDays: parsed.data.retentionDays,
      retentionMaxItems: parsed.data.retentionMaxItems,
    })
    .returning({ id: sources.id });
  void Promise.resolve(runSource(created!.id)).catch((err) =>
    logger.warn({ err, sourceId: created!.id }, 'Initial RSS scrape failed'),
  );
  revalidatePath('/[locale]', 'layout');
  revalidateAdmin();
  return { ok: true };
}

export async function previewRssSourceAction(url: string): Promise<FeedPreviewResult> {
  await requireAdmin();
  return previewFeedUrl(url);
}

export async function updateSourceAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const sourceId = sourceIdSchema.safeParse(formData.get('sourceId'));
  if (!sourceId.success) return { error: 'invalid_input' };
  const [source] = await db.select().from(sources).where(eq(sources.id, sourceId.data)).limit(1);
  if (!source) return { error: 'not_found' };
  const patch: Partial<typeof sources.$inferInsert> = {};
  const retentionDays = optionalNumber(formData.get('retentionDays'));
  const retentionMaxItems = optionalNumber(formData.get('retentionMaxItems'));
  if (formData.has('retentionDays') || formData.has('retentionMaxItems')) {
    if (
      (retentionDays !== null && (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 365)) ||
      (retentionMaxItems !== null && (!Number.isInteger(retentionMaxItems) || retentionMaxItems < 1 || retentionMaxItems > 1000))
    ) {
      return { error: 'invalid_input' };
    }
    patch.retentionDays = retentionDays;
    patch.retentionMaxItems = retentionMaxItems;
  }
  if (source.kind === 'rss') {
    const name = formData.get('name');
    const url = formData.get('url');
    const homeUrl = formData.get('homeUrl');
    if (typeof name === 'string' && name.trim()) {
      if (name.trim().length > 60) return { error: 'invalid_input' };
      patch.name = name.trim();
    }
    if (typeof url === 'string' && url.trim()) {
      const safeUrl = await validatePublicHttpUrl(url);
      if (!safeUrl) return { error: 'invalid_input' };
      patch.url = safeUrl;
    }
    if (typeof homeUrl === 'string') {
      if (homeUrl.trim()) {
        const safeHome = await validatePublicHttpUrl(homeUrl);
        if (!safeHome) return { error: 'invalid_input' };
        patch.homeUrl = safeHome;
      } else {
        patch.homeUrl = null;
      }
    }
  }
  patch.updatedAt = new Date();
  await db.update(sources).set(patch).where(eq(sources.id, sourceId.data));
  revalidatePath('/[locale]', 'layout');
  revalidateAdmin();
  return { ok: true };
}

const SOURCE_DELETE_BATCH_SIZE = 500;

/** Deletes a source's items in bounded batches, cleaning each committed batch's media keys. */
async function deleteSourceItems(sourceId: string): Promise<void> {
  for (;;) {
    // A deterministic id-ordered subquery avoids an OFFSET that grows with every batch; each
    // statement deletes at most SOURCE_DELETE_BATCH_SIZE rows and returns only their image keys.
    const deleted = await db
      .delete(items)
      .where(
        inArray(
          items.id,
          db
            .select({ id: items.id })
            .from(items)
            .where(eq(items.sourceId, sourceId))
            .orderBy(asc(items.id))
            .limit(SOURCE_DELETE_BATCH_SIZE),
        ),
      )
      .returning({ imageKey: items.imageKey });
    if (deleted.length === 0) break;
    for (const row of deleted) {
      if (!row.imageKey) continue;
      try {
        await deleteMedia(row.imageKey);
      } catch (error) {
        // Best-effort: a failed unlink must not undo the committed row deletion nor stop
        // cleanup of the remaining keys in this or later batches.
        logger.warn({ err: error, imageKey: row.imageKey, sourceId }, 'source media cleanup failed');
      }
    }
  }
  await db.delete(sources).where(eq(sources.id, sourceId));
}

export async function deleteSourceAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const sourceId = sourceIdSchema.safeParse(formData.get('sourceId'));
  if (!sourceId.success) return { error: 'invalid_input' };
  const [source] = await db.select().from(sources).where(eq(sources.id, sourceId.data)).limit(1);
  if (!source) return { error: 'not_found' };
  if (source.kind !== 'rss') return { error: 'builtin_source' };

  // Serialize with ingestion on the shared scrape lock (same key as C2/C3). Fail fast so an
  // active scrape is never deleted beneath; a competing scrape already reports `skipped`.
  const result = await withDbLock(`scrape:${source.id}`, () => deleteSourceItems(source.id), {
    wait: false,
  });
  if (!result.acquired) return { error: 'source_busy' };

  revalidatePath('/[locale]', 'layout');
  revalidateAdmin();
  return { ok: true };
}

export async function setAllSourcesEnabledAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const enabled = formData.get('enabled');
  if (enabled !== 'true' && enabled !== 'false') return { error: 'invalid_input' };
  await db
    .update(sources)
    .set({ enabled: enabled === 'true', updatedAt: new Date() });
  revalidatePath('/[locale]', 'layout');
  revalidateAdmin();
  return { ok: true };
}

export async function queueAllSourcesAction(): Promise<{ ok: true; count: number }> {
  await requireAdmin();
  const updated = await db
    .update(sources)
    .set({ lastRunAt: null, updatedAt: new Date() })
    .where(eq(sources.enabled, true))
    .returning({ id: sources.id });
  revalidateAdmin();
  return { ok: true, count: updated.length };
}

export async function sendTestEmailAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = z.email().safeParse(String(formData.get('to') ?? '').trim());
  if (!parsed.success) return { error: 'invalid_email' };
  const locale = toLocale((admin as { locale?: string }).locale);
  try {
    const subject = await translate(locale, 'emails.test.subject');
    const body = await translate(locale, 'emails.test.body');
    await sendEmail({ to: parsed.data, subject, text: body, html: `<p>${body}</p>` });
    return { ok: true };
  } catch (error) {
    logger.error({ err: error }, 'Test email failed');
    return { error: 'send_failed' };
  }
}

export async function setSourceEnabledAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const sourceId = sourceIdSchema.safeParse(formData.get('sourceId'));
  const enabled = formData.get('enabled');
  if (!sourceId.success || (enabled !== 'true' && enabled !== 'false')) return { error: 'invalid_input' };
  await db
    .update(sources)
    .set({ enabled: enabled === 'true', updatedAt: new Date() })
    .where(eq(sources.id, sourceId.data));
  revalidateAdmin();
  return { ok: true };
}

export async function reviewSuggestionAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get('id'));
  const status = z.enum(['done', 'denied']).safeParse(formData.get('status'));
  if (!id.success || !status.success) return;
  const note = String(formData.get('adminNote') ?? '');
  await reviewSuggestion(id.data, admin.id, status.data, note);
  revalidatePath('/[locale]/admin/suggestions', 'page');
  revalidateAdmin();
}

export async function approveAndCreateSourceAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get('id'));
  if (!id.success) return { error: 'invalid_input' };
  const name = String(formData.get('name') ?? '').trim();
  const feedUrl = String(formData.get('feedUrl') ?? '').trim();
  const homeUrl = String(formData.get('homeUrl') ?? '').trim();
  const adminNote = String(formData.get('adminNote') ?? '');
  const result = await approveSuggestionAndCreateSource(id.data, admin.id, {
    name: name || undefined,
    feedUrl: feedUrl || undefined,
    homeUrl: homeUrl || undefined,
    adminNote,
  });
  if ('error' in result) return result;
  void Promise.resolve(runSource(result.sourceId)).catch((err) =>
    logger.warn({ err, sourceId: result.sourceId }, 'Initial suggestion RSS scrape failed'),
  );
  revalidatePath('/[locale]', 'layout');
  revalidateAdmin();
  return { ok: true };
}

export async function createUserAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(80),
      email: z.email().max(200),
      password: z.string().min(8).max(128),
      role: roleSchema,
    })
    .safeParse({
      name: formData.get('name'),
      email: formData.get('email'),
      password: formData.get('password'),
      role: formData.get('role'),
    });
  if (!parsed.success) return { error: 'invalid_input' };
  const result = await createUserByAdmin(admin.id, parsed.data);
  if ('error' in result) return { error: result.error };
  revalidateAdmin();
  return { ok: true };
}

export async function updateUserAction(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const target = userIdSchema.safeParse(formData.get('targetUserId'));
  const name = String(formData.get('name') ?? '').trim();
  if (!target.success || !name || name.length > 80) return { error: 'invalid_input' };

  const removeAvatar = formData.get('removeAvatar') === 'true';
  const file = formData.get('avatar');
  let image: string | null | undefined;

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_AVATAR_BYTES || !file.type.toLowerCase().startsWith('image/')) {
      return { error: 'invalid_file' };
    }
    const saved = await saveAvatar(target.data, Buffer.from(await file.arrayBuffer()));
    if (!saved) return { error: 'invalid_file' };
    image = `/api/avatar/${target.data}?v=${Date.now()}`;
  } else if (removeAvatar) {
    await deleteAvatar(target.data);
    image = null;
  }

  const result = await updateUserProfileByAdmin(admin.id, target.data, {
    name,
    ...(image !== undefined ? { image } : {}),
  });
  if ('error' in result) return { error: result.error };
  revalidatePath('/[locale]', 'layout');
  revalidateAdmin();
  return { ok: true };
}
