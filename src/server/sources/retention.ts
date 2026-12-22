import { and, desc, eq, isNotNull, lt, notExists, notInArray, or } from 'drizzle-orm';
import { db } from '../db';
import { items, userItemStates } from '../db/schema';

/** Deletes items past the age or count limit for a source in SQL (excluding saved items); returns deleted image keys. */
export async function pruneSource(
  sourceId: string,
  limits: { retentionDays: number; retentionMaxItems: number },
  now: Date = new Date(),
): Promise<{ deleted: number; imageKeys: string[] }> {
  const cutoff = new Date(now.getTime() - limits.retentionDays * 86_400_000);
  const keepSubquery = db
    .select({ id: items.id })
    .from(items)
    .where(eq(items.sourceId, sourceId))
    .orderBy(desc(items.firstSeenAt), desc(items.id))
    .limit(Math.max(0, limits.retentionMaxItems));

  const savedByAnyone = db
    .select({ itemId: userItemStates.itemId })
    .from(userItemStates)
    .where(and(eq(userItemStates.itemId, items.id), isNotNull(userItemStates.savedAt)));

  const deletedRows = await db
    .delete(items)
    .where(
      and(
        eq(items.sourceId, sourceId),
        or(lt(items.firstSeenAt, cutoff), notInArray(items.id, keepSubquery)),
        notExists(savedByAnyone),
      ),
    )
    .returning({ id: items.id, imageKey: items.imageKey });

  return {
    deleted: deletedRows.length,
    imageKeys: deletedRows.map((row) => row.imageKey).filter((key): key is string => Boolean(key)),
  };
}
