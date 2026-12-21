'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/server/auth/guard';
import {
  removeSubscription,
  setSubscriptionDisplayMode,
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
  await upsertSubscription(user.id, sourceId);
  revalidate();
}

export async function setDisplayModeAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const sourceId = sourceIdSchema.parse(formData.get('sourceId'));
  const displayMode = modeSchema.parse(formData.get('displayMode'));
  await setSubscriptionDisplayMode(user.id, sourceId, displayMode);
  revalidate();
}

export async function unsubscribeAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const sourceId = sourceIdSchema.parse(formData.get('sourceId'));
  await removeSubscription(user.id, sourceId);
  revalidate();
}
