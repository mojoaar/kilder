'use server';

import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireAdmin } from '@/server/auth/guard';
import {
  deleteUserByAdmin,
  revokeUserSessions,
  setUserBannedByAdmin,
  setUserRoleByAdmin,
} from '@/server/auth/admin';
import { deleteAvatar } from '@/server/media/avatar';
import { db } from '@/server/db';
import { sources } from '@/server/db/schema';
import { user as userTable } from '@/server/db/auth-schema';
import { getSettings, settingsSchema, updateSettings } from '@/server/settings/service';
import { runSource } from '@/server/sources/scrape';
import { sendEmail } from '@/server/email/send';
import { translate } from '@/i18n/messages';
import { toLocale } from '@/i18n/routing';
import { logger } from '@/server/logger';

type ActionResult = { ok: true } | { error: string };

const sourceIdSchema = z.uuid();
const userIdSchema = z.string().trim().min(1).max(64);
const roleSchema = z.enum(['admin', 'user']);

function revalidateAdmin() {
  revalidatePath('/[locale]/admin', 'page');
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
  const feedMaxItemsRaw = formData.get('feedMaxItems');
  const failureAlertsRaw = formData.get('failureAlerts');
  const parsed = settingsSchema.safeParse({
    siteName: formData.get('siteName'),
    siteDescription: formData.get('siteDescription') || 'News from the sources you follow, in one place.',
    registrationOpen: registration === 'true' || registration === 'on' || registration === '1',
    scrapeIntervalMinutes: Number(formData.get('scrapeIntervalMinutes')),
    retentionDays: Number(formData.get('retentionDays')),
    retentionMaxItems: Number(formData.get('retentionMaxItems')),
    defaultTheme: formData.get('defaultTheme'),
    showTags: showTagsRaw === 'true' || showTagsRaw === 'on' || showTagsRaw === '1',
    pageSize: pageSizeRaw === null ? 30 : Number(pageSizeRaw),
    emailTransport: formData.get('emailTransport') ?? current.emailTransport,
    emailFrom: formData.get('emailFrom') ?? current.emailFrom,
    resendApiKey: typeof rawKey === 'string' && rawKey.trim() ? rawKey.trim() : current.resendApiKey,
    feedMaxItems: feedMaxItemsRaw === null ? current.feedMaxItems : Number(feedMaxItemsRaw),
    failureAlerts: failureAlertsRaw === 'true' || failureAlertsRaw === 'on' || failureAlertsRaw === '1',
  });
  if (!parsed.success) return { error: 'invalid_input' };
  await updateSettings(parsed.data);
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
