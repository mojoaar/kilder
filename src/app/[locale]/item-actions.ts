'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/server/auth/guard';
import { markItemsRead, setItemState } from '@/server/items/state';

const toggleSchema = z.object({
  itemId: z.string().min(1).max(100),
  saved: z.boolean().optional(),
  read: z.boolean().optional(),
});

export async function toggleItemStateAction(input: {
  itemId: string;
  saved?: boolean;
  read?: boolean;
}): Promise<{ ok: true; saved: boolean; read: boolean } | { error: string }> {
  const user = await requireUser();
  const parsed = toggleSchema.safeParse(input);
  if (!parsed.success) return { error: 'invalid_input' };
  const res = await setItemState(user.id, parsed.data.itemId, {
    saved: parsed.data.saved,
    read: parsed.data.read,
  });
  if ('error' in res) return res;
  revalidatePath('/[locale]', 'page');
  return { ok: true, saved: res.saved, read: res.read };
}

export async function markPageReadAction(
  itemIds: string[],
): Promise<{ ok: true; count: number } | { error: string }> {
  const user = await requireUser();
  const parsed = z.array(z.string().min(1).max(100)).max(200).safeParse(itemIds);
  if (!parsed.success) return { error: 'invalid_input' };
  const count = await markItemsRead(user.id, parsed.data);
  revalidatePath('/[locale]', 'page');
  return { ok: true, count };
}
