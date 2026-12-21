import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db';
import { items } from '../db/schema';

/** Deletes items past the age or count limit for a source; returns deleted image keys. */
export async function pruneSource(
  sourceId: string,
  limits: { retentionDays: number; retentionMaxItems: number },
  now: Date = new Date(),
): Promise<{ deleted: number; imageKeys: string[] }> {
  const cutoff = new Date(now.getTime() - limits.retentionDays * 86_400_000);
  const rows = await db
    .select({ id: items.id, firstSeenAt: items.firstSeenAt, imageKey: items.imageKey })
    .from(items)
    .where(eq(items.sourceId, sourceId))
    .orderBy(desc(items.firstSeenAt), desc(items.id));

  const toDelete = rows.filter(
    (row, index) => index >= limits.retentionMaxItems || row.firstSeenAt < cutoff,
  );
  if (toDelete.length === 0) return { deleted: 0, imageKeys: [] };

  await db.delete(items).where(
    inArray(
      items.id,
      toDelete.map((row) => row.id),
    ),
  );
  return {
    deleted: toDelete.length,
    imageKeys: toDelete
      .map((row) => row.imageKey)
      .filter((key): key is string => Boolean(key)),
  };
}
