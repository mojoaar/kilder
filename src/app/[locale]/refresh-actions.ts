'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { requireUser } from '@/server/auth/guard';
import { db } from '@/server/db';
import { sources, subscriptions } from '@/server/db/schema';
import { runSource } from '@/server/sources/scrape';

const COOLDOWN_MS = 60_000;

export async function refreshSourceAction(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  const parsed = z.uuid().safeParse(formData.get('sourceId'));
  if (!parsed.success) return { ok: false, error: 'invalid_input' };
  const [row] = await db
    .select({ id: sources.id, enabled: sources.enabled, lastRunAt: sources.lastRunAt })
    .from(sources)
    .innerJoin(
      subscriptions,
      and(eq(subscriptions.sourceId, sources.id), eq(subscriptions.userId, user.id)),
    )
    .where(eq(sources.id, parsed.data))
    .limit(1);
  if (!row || !row.enabled) return { ok: false, error: 'not_found' };
  if (row.lastRunAt && Date.now() - row.lastRunAt.getTime() < COOLDOWN_MS) {
    return { ok: false, error: 'cooldown' };
  }
  const result = await runSource(row.id);
  revalidatePath('/[locale]', 'page');
  revalidatePath('/[locale]/sources', 'page');
  if (result.status === 'ok') return { ok: true };
  if (result.status === 'skipped') return { ok: false, error: 'already_running' };
  return { ok: false, error: 'failed' };
}
