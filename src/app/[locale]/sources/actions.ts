'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { parseTags } from '@/lib/tags';
import { requireUser } from '@/server/auth/guard';
import {
  removeSubscription,
  setSubscriptionDisplayMode,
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
