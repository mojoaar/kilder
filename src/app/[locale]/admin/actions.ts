'use server';

import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { requireAdmin } from '@/server/auth/guard';
import { setUserRoleByAdmin } from '@/server/auth/admin';
import { db } from '@/server/db';
import { sources } from '@/server/db/schema';
import { settingsSchema, updateSettings } from '@/server/settings/service';
import { parseTags } from '@/lib/tags';
import { runSource } from '@/server/sources/scrape';

type ActionResult = { ok: true } | { error: string };

const sourceIdSchema = z.uuid();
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
  const target = sourceIdSchema.safeParse(formData.get('targetUserId'));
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

export async function updateSettingsAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const registration = formData.get('registrationOpen');
  const parsed = settingsSchema.safeParse({
    siteName: formData.get('siteName'),
    registrationOpen: registration === 'true' || registration === 'on' || registration === '1',
    scrapeIntervalMinutes: Number(formData.get('scrapeIntervalMinutes')),
    retentionDays: Number(formData.get('retentionDays')),
    retentionMaxItems: Number(formData.get('retentionMaxItems')),
    defaultTheme: formData.get('defaultTheme'),
  });
  if (!parsed.success) return { error: 'invalid_input' };
  await updateSettings(parsed.data);
  revalidatePath('/[locale]', 'layout');
  revalidateAdmin();
  return { ok: true };
}

export async function setSourceTagsAction(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const sourceId = sourceIdSchema.safeParse(formData.get('sourceId'));
  if (!sourceId.success) return { error: 'invalid_input' };
  const tags = parseTags(String(formData.get('tags') ?? ''));
  await db
    .update(sources)
    .set({ tags, updatedAt: new Date() })
    .where(eq(sources.id, sourceId.data));
  revalidatePath('/[locale]', 'layout');
  revalidateAdmin();
  return { ok: true };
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
