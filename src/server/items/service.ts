import { and, asc, count, desc, eq, gt, gte, lt, or, sql } from 'drizzle-orm';
import { db } from '../db';
import { items, sources, subscriptions, type DisplayMode } from '../db/schema';
import { getEnv } from '../env';
import { ApiError } from '../api/http';

export type ItemView = {
  id: string;
  sourceId: string;
  sourceKey: string;
  sourceName: string;
  title: string;
  url: string;
  section: string | null;
  publishedAt: string | null;
  teaser: string | null;
  imageUrl: string | null;
  firstSeenAt: string;
  displayMode: DisplayMode;
  tags: string[];
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ItemRow = {
  id: string;
  sourceId: string;
  sourceKey: string;
  sourceName: string;
  title: string;
  url: string;
  section: string | null;
  publishedAt: Date | null;
  teaser: string | null;
  imageKey: string | null;
  firstSeenAt: Date;
  displayMode: DisplayMode;
  tags: string[];
  sortTime: Date;
};

/** Date the card shows: publisher date when known, otherwise when Kilder first saw it. */
const sortTime = items.sortAt;

function toView(row: ItemRow): ItemView {
  const baseUrl = getEnv().APP_URL.replace(/\/+$/, '');
  return {
    id: row.id,
    sourceId: row.sourceId,
    sourceKey: row.sourceKey,
    sourceName: row.sourceName,
    title: row.title,
    url: row.url,
    section: row.section,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    teaser: row.teaser,
    imageUrl: row.imageKey ? `${baseUrl}/api/media/${row.imageKey}` : null,
    firstSeenAt: row.firstSeenAt.toISOString(),
    displayMode: row.displayMode,
    tags: row.tags ?? [],
  };
}

const selection = {
  id: items.id,
  sourceId: items.sourceId,
  sourceKey: sources.key,
  sourceName: sources.name,
  title: items.title,
  url: items.url,
  section: items.section,
  publishedAt: items.publishedAt,
  teaser: items.teaser,
  imageKey: items.imageKey,
  firstSeenAt: items.firstSeenAt,
  displayMode: subscriptions.displayMode,
  tags: subscriptions.tags,
  sortTime,
};

function encodeCursor(row: { sortTime: Date; id: string }): string {
  return Buffer.from(`${new Date(row.sortTime).toISOString()}|${row.id}`, 'utf8').toString('base64url');
}

const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function decodeCursor(cursor: string): { firstSeenAt: Date; id: string } {
  const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
  const separator = decoded.indexOf('|');
  const stamp = separator > 0 ? decoded.slice(0, separator) : '';
  const id = separator > 0 ? decoded.slice(separator + 1) : '';
  const date = ISO_PATTERN.test(stamp) ? new Date(stamp) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString() !== stamp || !UUID_PATTERN.test(id)) {
    throw new ApiError(400, 'invalid_cursor', 'Invalid cursor');
  }
  return { firstSeenAt: date, id };
}

export type ListItemsParams = {
  userId: string;
  sourceKey?: string;
  tag?: string;
  since?: Date;
  q?: string;
  cursor?: string;
  limit?: number;
  offset?: number;
  order?: 'asc' | 'desc';
  includeTotal?: boolean;
};

/** Items from sources the user subscribes to, newest first, cursor-paginated. */
export async function listItems(
  params: ListItemsParams,
): Promise<{ data: ItemView[]; nextCursor: string | null; total: number | null }> {
  const limit = params.limit ?? 30;
  const conditions = [eq(subscriptions.userId, params.userId)];
  if (params.sourceKey) conditions.push(eq(sources.key, params.sourceKey));
  if (params.tag) conditions.push(sql`${params.tag} = ANY(${subscriptions.tags})`);
  if (params.since) conditions.push(gte(items.firstSeenAt, params.since));
  if (params.q) {
    const needle = `%${params.q.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(
      sql`(${items.searchVector} @@ websearch_to_tsquery('simple', ${params.q}) or ${items.title} ilike ${needle} or ${items.teaser} ilike ${needle})`,
    );
  }
  const baseConditions = [...conditions];
  const ascending = params.order === 'asc';
  if (params.cursor !== undefined) {
    const cursor = decodeCursor(params.cursor);
    const cursorTime = sql`${cursor.firstSeenAt.toISOString()}::timestamptz`;
    conditions.push(
      ascending
        ? or(
            gt(sortTime, cursorTime),
            and(eq(sortTime, cursorTime), gt(items.id, cursor.id)),
          )!
        : or(
            lt(sortTime, cursorTime),
            and(eq(sortTime, cursorTime), lt(items.id, cursor.id)),
          )!,
    );
  }

  const rows = await db
    .select(selection)
    .from(items)
    .innerJoin(subscriptions, eq(subscriptions.sourceId, items.sourceId))
    .innerJoin(sources, eq(sources.id, items.sourceId))
    .where(and(...conditions))
    .orderBy(...(ascending ? [asc(sortTime), asc(items.id)] : [desc(sortTime), desc(items.id)]))
    .limit(limit + 1)
    .offset(params.cursor === undefined ? Math.max(0, params.offset ?? 0) : 0);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  let total: number | null = null;
  if (params.includeTotal) {
    const [row] = await db
      .select({ value: count() })
      .from(items)
      .innerJoin(subscriptions, eq(subscriptions.sourceId, items.sourceId))
      .innerJoin(sources, eq(sources.id, items.sourceId))
      .where(and(...baseConditions));
    total = Number(row?.value ?? 0);
  }
  return {
    data: page.map(toView),
    nextCursor: hasMore && last ? encodeCursor(last) : null,
    total,
  };
}

export async function getItem(userId: string, id: string): Promise<ItemView | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const [row] = await db
    .select(selection)
    .from(items)
    .innerJoin(subscriptions, eq(subscriptions.sourceId, items.sourceId))
    .innerJoin(sources, eq(sources.id, items.sourceId))
    .where(and(eq(items.id, id), eq(subscriptions.userId, userId)))
    .limit(1);
  return row ? toView(row) : null;
}

export async function listFeedItems(
  userId: string,
  limit = 100,
  filters: { sourceKey?: string; tag?: string; q?: string } = {},
): Promise<ItemView[]> {
  const { data } = await listItems({
    userId,
    limit,
    sourceKey: filters.sourceKey || undefined,
    tag: filters.tag || undefined,
    q: filters.q || undefined,
  });
  return data;
}
