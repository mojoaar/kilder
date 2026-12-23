'use server';

import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { isMode, isTheme, type Mode, type Theme } from '@/lib/theme';
import { parseColumns, parseWidth, type Width } from '@/lib/layout';
import { requireUser } from '@/server/auth/guard';
import { createApiToken, revokeApiToken, SCOPES, type Scope } from '@/server/api/token';
import { db } from '@/server/db';
import { user } from '@/server/db/schema';
import { regenerateFeedToken } from '@/server/feeds/tokens';
import { deleteAvatar, MAX_AVATAR_BYTES, saveAvatar } from '@/server/media/avatar';
import { getAuth } from '@/server/auth/auth';
import { deleteSelfAccount } from '@/server/auth/admin';
import { savePushSubscription, removePushSubscription, validatePushEndpoint } from '@/server/push/subscriptions';
import { pushConfigured, sendPushToUser } from '@/server/push/send';
import { getSettings } from '@/server/settings/service';
import { importOpmlForUser, MAX_OPML_BYTES } from '@/server/subscriptions/opml';

const nameSchema = z.string().trim().min(1).max(60);

export async function createTokenAction(
  formData: FormData,
): Promise<{ raw: string; prefix: string } | { error: string }> {
  const current = await requireUser();
  const parsedName = nameSchema.safeParse(formData.get('name'));
  if (!parsedName.success) return { error: 'invalid_name' };
  const scopes = formData
    .getAll('scopes')
    .filter((scope): scope is Scope => (SCOPES as readonly string[]).includes(String(scope)));
  if (scopes.length === 0) return { error: 'invalid_scopes' };
  const created = await createApiToken(current.id, parsedName.data, scopes);
  revalidatePath('/[locale]/settings', 'page');
  return { raw: created.raw, prefix: created.prefix };
}

export async function revokeTokenAction(formData: FormData): Promise<void> {
  const current = await requireUser();
  const id = z.uuid().parse(formData.get('id'));
  await revokeApiToken(current.id, id);
  revalidatePath('/[locale]/settings', 'page');
}

export async function regenerateFeedAction(): Promise<void> {
  const current = await requireUser();
  await regenerateFeedToken(current.id);
  revalidatePath('/[locale]/settings', 'page');
}

export async function uploadAvatarAction(
  formData: FormData,
): Promise<{ ok: true; image: string } | { error: 'invalid_file' | 'save_failed' }> {
  const current = await requireUser();
  const file = formData.get('avatar');
  if (
    !(file instanceof File) ||
    file.size === 0 ||
    file.size > MAX_AVATAR_BYTES ||
    !file.type.toLowerCase().startsWith('image/')
  ) {
    return { error: 'invalid_file' };
  }
  const saved = await saveAvatar(current.id, Buffer.from(await file.arrayBuffer()));
  if (!saved) return { error: 'save_failed' };
  const image = `/api/avatar/${current.id}?v=${Date.now()}`;
  await db.update(user).set({ image, updatedAt: new Date() }).where(eq(user.id, current.id));
  revalidatePath('/[locale]', 'layout');
  revalidatePath('/[locale]/settings', 'page');
  return { ok: true, image };
}

export async function removeAvatarAction(): Promise<{ ok: true }> {
  const current = await requireUser();
  await deleteAvatar(current.id);
  await db.update(user).set({ image: null, updatedAt: new Date() }).where(eq(user.id, current.id));
  revalidatePath('/[locale]', 'layout');
  revalidatePath('/[locale]/settings', 'page');
  return { ok: true };
}

export async function setAppearanceAction(formData: FormData): Promise<void> {
  const current = await requireUser();
  const theme = formData.get('theme');
  const mode = formData.get('mode');
  if (!isTheme(theme) || !isMode(mode)) throw new Error('invalid_appearance');
  const rawColumns = formData.get('columns');
  const columns = rawColumns === null ? undefined : parseColumns(rawColumns, 2);
  const rawWidth = formData.get('width');
  const width = rawWidth === null ? undefined : parseWidth(rawWidth, 'medium');
  await db
    .update(user)
    .set({
      theme: theme satisfies Theme,
      themeMode: mode satisfies Mode,
      ...(columns !== undefined ? { columns: String(columns) } : {}),
      ...(width !== undefined ? { width: width satisfies Width } : {}),
    })
    .where(eq(user.id, current.id));
  revalidatePath('/[locale]', 'layout');
  revalidatePath('/[locale]/settings', 'page');
}

export async function deleteAccountAction(
  formData: FormData,
): Promise<{ ok: true } | { error: 'confirm_mismatch' | 'invalid_password' | 'last_admin' }> {
  const current = await requireUser();
  if (String(formData.get('confirm') ?? '') !== 'DELETE') return { error: 'confirm_mismatch' };
  const password = String(formData.get('password') ?? '');
  if (!password) return { error: 'invalid_password' };
  try {
    await getAuth().api.verifyPassword({ body: { password }, headers: await headers() });
  } catch {
    return { error: 'invalid_password' };
  }
  try {
    await deleteSelfAccount(current.id);
  } catch (error) {
    if (error instanceof Error && error.message === 'last_admin') return { error: 'last_admin' };
    throw error;
  }
  await deleteAvatar(current.id);
  const jar = await cookies();
  for (const name of ['better-auth.session_token', '__Secure-better-auth.session_token']) {
    try {
      jar.delete(name);
    } catch {
      // cookie may not exist
    }
  }
  return { ok: true };
}

const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().refine((u) => u.startsWith('https://')),
  keys: z.object({ p256dh: z.string().min(1).max(500), auth: z.string().min(1).max(500) }),
});

export async function subscribePushAction(
  formData: FormData,
): Promise<{ ok: true } | { error: 'invalid_subscription' }> {
  const current = await requireUser();
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(String(formData.get('subscription') ?? ''));
  } catch {
    return { error: 'invalid_subscription' };
  }
  const parsed = pushSubscriptionSchema.safeParse(parsedJson);
  if (!parsed.success) return { error: 'invalid_subscription' };
  let endpoint: string;
  try {
    endpoint = await validatePushEndpoint(parsed.data.endpoint);
  } catch {
    return { error: 'invalid_subscription' };
  }
  const saved = await savePushSubscription(
    current.id,
    { endpoint, keys: parsed.data.keys },
    String(formData.get('userAgent') ?? '') || null,
  );
  // Device cap ('limit'), cross-user conflict, and invalid endpoints all reuse the
  // existing invalid-subscription message; internal DB failures still propagate.
  if ('error' in saved) return { error: 'invalid_subscription' };
  return { ok: true };
}

export async function unsubscribePushAction(formData: FormData): Promise<{ ok: true }> {
  const current = await requireUser();
  const endpoint = String(formData.get('endpoint') ?? '');
  if (endpoint) await removePushSubscription(current.id, endpoint);
  return { ok: true };
}

export async function sendTestPushAction(): Promise<{ ok: true; sent: number } | { error: 'push_not_configured' | 'no_subscription' }> {
  const current = await requireUser();
  if (!pushConfigured()) return { error: 'push_not_configured' };
  const settings = await getSettings();
  const result = await sendPushToUser(
    current.id,
    {
      title: settings.siteName,
      body: 'Test notification',
      url: '/settings',
      tag: 'kilder-test',
    },
    { bypassQuietHours: true },
  );
  if (result.sent === 0 && result.removed === 0) return { error: 'no_subscription' };
  return { ok: true, sent: result.sent };
}

export async function setPushQuietHoursAction(
  formData: FormData,
): Promise<{ ok: true } | { error: 'invalid_input' }> {
  const current = await requireUser();
  const rawStart = String(formData.get('quietStart') ?? '').trim();
  const rawEnd = String(formData.get('quietEnd') ?? '').trim();
  if (!rawStart && !rawEnd) {
    await db
      .update(user)
      .set({ pushQuietStart: null, pushQuietEnd: null })
      .where(eq(user.id, current.id));
    revalidatePath('/[locale]/settings', 'page');
    return { ok: true };
  }
  const start = Number(rawStart);
  const end = Number(rawEnd);
  if (
    !rawStart ||
    !rawEnd ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start > 23 ||
    end < 0 ||
    end > 23 ||
    start === end
  ) {
    return { error: 'invalid_input' };
  }
  await db
    .update(user)
    .set({ pushQuietStart: start, pushQuietEnd: end })
    .where(eq(user.id, current.id));
  revalidatePath('/[locale]/settings', 'page');
  return { ok: true };
}

export async function importOpmlAction(
  formData: FormData,
): Promise<
  | { ok: true; matchedCount: number; unmatchedCount: number; suggestedCount: number }
  | { error: 'missing_file' | 'too_large' | 'empty' }
> {
  const current = await requireUser();
  const file = formData.get('opml');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'missing_file' };
  }
  if (file.size > MAX_OPML_BYTES) {
    return { error: 'too_large' };
  }
  const xml = await file.text();
  const suggestUnmatched = formData.get('suggestUnmatched') === 'true';
  const result = await importOpmlForUser(current.id, xml, { suggestUnmatched });
  if ('error' in result) return result;
  revalidatePath('/[locale]/sources', 'page');
  revalidatePath('/[locale]', 'page');
  revalidatePath('/[locale]/settings', 'page');
  return result;
}

