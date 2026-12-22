'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { parseTags } from '@/lib/tags';
import { requireUser } from '@/server/auth/guard';
import { createSuggestion } from '@/server/suggestions/service';
import {
  removeSubscription,
  setSubscriptionDisplayMode,
  setSubscriptionPushEnabled,
  setSubscriptionTags,
  upsertSubscription,
} from '@/server/subscriptions/service';

const sourceIdSchema = z.uuid();
const modeSchema = z.enum(['headline', 'teaser']);

function revalidate() {
  revalidatePath('/[locale]/sources', 'page');
  revalidatePath('/[locale]', 'page');
}

export async function subscribeAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const sourceId = sourceIdSchema.parse(formData.get('sourceId'));
  const rawTags = formData.get('tags');
  const tags = typeof rawTags === 'string' && rawTags.trim() ? parseTags(rawTags) : undefined;
  await upsertSubscription(user.id, sourceId, undefined, tags);
  revalidate();
}

export async function setDisplayModeAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const sourceId = sourceIdSchema.parse(formData.get('sourceId'));
  const displayMode = modeSchema.parse(formData.get('displayMode'));
  await setSubscriptionDisplayMode(user.id, sourceId, displayMode);
  revalidate();
}

export async function setTagsAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const sourceId = sourceIdSchema.parse(formData.get('sourceId'));
  const tags = parseTags(String(formData.get('tags') ?? ''));
  await setSubscriptionTags(user.id, sourceId, tags);
  revalidate();
}

export async function unsubscribeAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const sourceId = sourceIdSchema.parse(formData.get('sourceId'));
  await removeSubscription(user.id, sourceId);
  revalidate();
}

export async function setSubscriptionPushAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const sourceId = sourceIdSchema.parse(formData.get('sourceId'));
  const pushEnabled = formData.get('pushEnabled') === 'true';
  await setSubscriptionPushEnabled(user.id, sourceId, pushEnabled);
  revalidate();
}

export async function suggestSourceAction(
  formData: FormData,
): Promise<{ ok: true } | { error: 'invalid_input' | 'duplicate' }> {
  const user = await requireUser();
  const name = String(formData.get('name') ?? '');
  const url = String(formData.get('url') ?? '');
  const note = String(formData.get('note') ?? '');
  const result = await createSuggestion(user.id, { name, url, note });
  if ('error' in result) return result;
  revalidate();
  return { ok: true };
}
