import { and, asc, countDistinct, desc, eq, gt, gte, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../db';
import { items, sources, subscriptions, userItemStates, type DisplayMode } from '../db/schema';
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
  saved: boolean;
  read: boolean;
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
  savedAt: Date | null;
  readAt: Date | null;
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
    displayMode: row.displayMode ?? 'teaser',
    tags: row.tags ?? [],
    saved: Boolean(row.savedAt),
    read: Boolean(row.readAt),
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

function encodeRelevanceCursor(row: { rank: number; sortTime: Date; id: string }): string {
  return Buffer.from(
    `r|${Number(row.rank)}|${new Date(row.sortTime).toISOString()}|${row.id}`,
    'utf8',
  ).toString('base64url');
}

const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function parseCursorTime(stamp: string): Date | null {
  if (!ISO_PATTERN.test(stamp)) return null;
  const date = new Date(stamp);
  return Number.isNaN(date.getTime()) || date.toISOString() !== stamp ? null : date;
}

function decodeCursor(cursor: string): { firstSeenAt: Date; id: string } {
  const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
  const separator = decoded.indexOf('|');
  const stamp = separator > 0 ? decoded.slice(0, separator) : '';
  const id = separator > 0 ? decoded.slice(separator + 1) : '';
  const date = parseCursorTime(stamp);
  if (!date || !UUID_PATTERN.test(id)) {
    throw new ApiError(400, 'invalid_cursor', 'Invalid cursor');
  }
  return { firstSeenAt: date, id };
}

function decodeRelevanceCursor(cursor: string): { rank: number; sortTime: Date; id: string } {
  const parts = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (parts.length !== 4 || parts[0] !== 'r') throw new ApiError(400, 'invalid_cursor', 'Invalid cursor');
  const rank = Number(parts[1]);
  const sortTime = parseCursorTime(parts[2] ?? '');
  const id = parts[3] ?? '';
  if (!Number.isFinite(rank) || !sortTime || !UUID_PATTERN.test(id)) {
    throw new ApiError(400, 'invalid_cursor', 'Invalid cursor');
  }
  return { rank, sortTime, id };
}

export type ListItemsParams = {
  userId: string;
  sourceKey?: string;
  tag?: string;
  since?: Date;
  q?: string;
  savedOnly?: boolean;
  unreadOnly?: boolean;
  cursor?: string;
  limit?: number;
  offset?: number;
  order?: 'asc' | 'desc' | 'relevance';
  includeTotal?: boolean;
};

/** Items from sources the user subscribes to (or saved items when savedOnly), newest first, cursor-paginated. */
export async function listItems(
  params: ListItemsParams,
): Promise<{ data: ItemView[]; nextCursor: string | null; total: number | null }> {
  const limit = params.limit ?? 30;
  const conditions = params.savedOnly
    ? [isNotNull(userItemStates.savedAt)]
    : [eq(subscriptions.userId, params.userId)];
  if (params.unreadOnly) conditions.push(isNull(userItemStates.readAt));
  if (params.sourceKey) conditions.push(eq(sources.key, params.sourceKey));
  if (params.tag) conditions.push(sql`${params.tag} = ANY(${subscriptions.tags})`);
  if (params.since) conditions.push(gte(items.firstSeenAt, params.since));
  const q = params.q?.trim() || undefined;
  if (q) {
    const needle = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(
      sql`(${items.searchVector} @@ websearch_to_tsquery('simple', ${q}) or ${items.title} ilike ${needle} or ${items.teaser} ilike ${needle} or ${sources.name} ilike ${needle} or coalesce(${items.section}, '') ilike ${needle})`,
    );
  }
  const relevanceOrder = params.order === 'relevance';
  if (relevanceOrder && !q) throw new ApiError(400, 'invalid_input', 'Relevance order requires q');
  const baseConditions = [...conditions];
  const ascending = params.order === 'asc';

  // Shared base: the user's authorized rows after every filter, one row per physical item
  // (and its user state). The page ranking and the canonical total both read from this
  // subquery, so their joins/filters cannot drift.
  const baseFields = {
    id: items.id,
    canonicalUrl: items.canonicalUrl,
    sourceId: items.sourceId,
    sourceKey: sources.key,
    sourceName: sources.name,
    title: items.title,
    url: items.url,
    section: items.section,
    publishedAt: items.publishedAt,
    teaser: items.teaser,
    imageKey: items.imageKey,
    searchVector: items.searchVector,
    firstSeenAt: items.firstSeenAt,
    displayMode: sql<DisplayMode>`coalesce(${subscriptions.displayMode}, 'teaser')`.as('displayMode'),
    tags: sql<string[]>`coalesce(${subscriptions.tags}, '{}'::text[])`.as('tags'),
    savedAt: userItemStates.savedAt,
    readAt: userItemStates.readAt,
    sortTime,
  };
  const base = (params.savedOnly
    ? db
        .select(baseFields)
        .from(items)
        .innerJoin(sources, eq(sources.id, items.sourceId))
        .innerJoin(
          userItemStates,
          and(eq(userItemStates.itemId, items.id), eq(userItemStates.userId, params.userId)),
        )
        .leftJoin(
          subscriptions,
          and(eq(subscriptions.sourceId, items.sourceId), eq(subscriptions.userId, params.userId)),
        )
        .where(and(...baseConditions))
    : db
        .select(baseFields)
        .from(items)
        .innerJoin(subscriptions, eq(subscriptions.sourceId, items.sourceId))
        .innerJoin(sources, eq(sources.id, items.sourceId))
        .leftJoin(
          userItemStates,
          and(eq(userItemStates.itemId, items.id), eq(userItemStates.userId, params.userId)),
        )
        .where(and(...baseConditions))
  ).as('base');

  const rankExpr = relevanceOrder
    ? sql<number>`ts_rank_cd(${base.searchVector}, websearch_to_tsquery('simple', ${q!}))::float8`
    : sql<number>`0::float8`;
  const windowOrder = relevanceOrder
    ? sql`${rankExpr} desc, ${base.sortTime} desc, ${base.id} desc`
    : ascending
      ? sql`${base.sortTime} asc, ${base.id} asc`
      : sql`${base.sortTime} desc, ${base.id} desc`;
  const ranked = db
    .select({
      id: base.id,
      sourceId: base.sourceId,
      sourceKey: base.sourceKey,
      sourceName: base.sourceName,
      title: base.title,
      url: base.url,
      section: base.section,
      publishedAt: base.publishedAt,
      teaser: base.teaser,
      imageKey: base.imageKey,
      firstSeenAt: base.firstSeenAt,
      displayMode: base.displayMode,
      tags: base.tags,
      savedAt: base.savedAt,
      readAt: base.readAt,
      sortTime: base.sortTime,
      rank: sql<number>`${rankExpr}`.as('rank'),
      rn: sql<number>`row_number() over (partition by ${base.canonicalUrl} order by ${windowOrder})`.as('rn'),
    })
    .from(base)
    .as('ranked');

  const outerConditions = [eq(ranked.rn, 1)];
  if (params.cursor !== undefined) {
    if (relevanceOrder) {
      const cursor = decodeRelevanceCursor(params.cursor);
      outerConditions.push(
        sql`(${ranked.rank}, ${ranked.sortTime}, ${ranked.id}) < (${cursor.rank}::float8, ${cursor.sortTime.toISOString()}::timestamptz, ${cursor.id}::uuid)`,
      );
    } else {
      const cursor = decodeCursor(params.cursor);
      const cursorTime = sql`${cursor.firstSeenAt.toISOString()}::timestamptz`;
      outerConditions.push(
        ascending
          ? or(
              gt(ranked.sortTime, cursorTime),
              and(eq(ranked.sortTime, cursorTime), gt(ranked.id, cursor.id)),
            )!
          : or(
              lt(ranked.sortTime, cursorTime),
              and(eq(ranked.sortTime, cursorTime), lt(ranked.id, cursor.id)),
            )!,
      );
    }
  }

  const rows = await db
    .select({
      id: ranked.id,
      sourceId: ranked.sourceId,
      sourceKey: ranked.sourceKey,
      sourceName: ranked.sourceName,
      title: ranked.title,
      url: ranked.url,
      section: ranked.section,
      publishedAt: ranked.publishedAt,
      teaser: ranked.teaser,
      imageKey: ranked.imageKey,
      firstSeenAt: ranked.firstSeenAt,
      displayMode: ranked.displayMode,
      tags: ranked.tags,
      savedAt: ranked.savedAt,
      readAt: ranked.readAt,
      sortTime: ranked.sortTime,
      rank: ranked.rank,
    })
    .from(ranked)
    .where(and(...outerConditions))
    .orderBy(
      ...(relevanceOrder
        ? [desc(ranked.rank), desc(ranked.sortTime), desc(ranked.id)]
        : ascending
          ? [asc(ranked.sortTime), asc(ranked.id)]
          : [desc(ranked.sortTime), desc(ranked.id)]),
    )
    .limit(limit + 1)
    .offset(params.cursor === undefined ? Math.max(0, params.offset ?? 0) : 0);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  let total: number | null = null;
  if (params.includeTotal) {
    // Count distinct canonical URLs over the same authorized/filtered base, without the
    // window ranking, cursor, limit or offset the page needs.
    const [row] = await db
      .select({ value: countDistinct(base.canonicalUrl) })
      .from(base);
    total = Number(row?.value ?? 0);
  }
  const lastRank = last && 'rank' in last ? Number((last as { rank: number }).rank) : 0;
  return {
    data: page.map((row) => toView(row)),
    nextCursor:
      hasMore && last
        ? relevanceOrder
          ? encodeRelevanceCursor({ rank: lastRank, sortTime: last.sortTime, id: last.id })
          : encodeCursor(last)
        : null,
    total,
  };
}

export async function getItem(userId: string, id: string): Promise<ItemView | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const [row] = await db
    .select({
      ...selection,
      displayMode: sql<DisplayMode>`coalesce(${subscriptions.displayMode}, 'teaser')`.as('displayMode'),
      tags: sql<string[]>`coalesce(${subscriptions.tags}, '{}'::text[])`.as('tags'),
      savedAt: userItemStates.savedAt,
      readAt: userItemStates.readAt,
    })
    .from(items)
    .innerJoin(sources, eq(sources.id, items.sourceId))
    .leftJoin(
      subscriptions,
      and(eq(subscriptions.sourceId, items.sourceId), eq(subscriptions.userId, userId)),
    )
    .leftJoin(
      userItemStates,
      and(eq(userItemStates.itemId, items.id), eq(userItemStates.userId, userId)),
    )
    .where(and(eq(items.id, id), or(isNotNull(subscriptions.sourceId), isNotNull(userItemStates.savedAt))!))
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
