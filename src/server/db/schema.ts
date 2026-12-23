import { sql } from 'drizzle-orm';
import {
  customType,
  bigint,
  boolean,
  doublePrecision,
  integer,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth-schema';

export type Role = 'user' | 'admin';
export type DisplayMode = 'headline' | 'teaser';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const tsvector = customType<{ data: string }>({ dataType() { return 'tsvector'; } });

export const sources = pgTable('sources', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  kind: text('kind').$type<'builtin' | 'rss'>().notNull().default('builtin'),
  homeUrl: text('home_url'),
  retentionDays: integer('retention_days'),
  retentionMaxItems: integer('retention_max_items'),
  enabled: boolean('enabled').notNull().default(true),
  lastRunAt: ts('last_run_at'),
  lastOkAt: ts('last_ok_at'),
  lastError: text('last_error'),
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const items = pgTable(
  'items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    url: text('url').notNull(),
    canonicalUrl: text('canonical_url').notNull(),
    section: text('section'),
    publishedAt: ts('published_at'),
    teaser: text('teaser'),
    imageKey: text('image_key'),
    enrichmentAttemptedAt: ts('enrichment_attempted_at'),
    enrichmentAttemptCount: integer('enrichment_attempt_count').notNull().default(0),
    firstSeenAt: ts('first_seen_at').notNull().defaultNow(),
    sortAt: ts('sort_at').generatedAlwaysAs(sql`coalesce(published_at, first_seen_at)`).notNull(),
    searchVector: tsvector('search_vector')
      .generatedAlwaysAs(sql`to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(teaser, ''))`)
      .notNull(),
  },
  (t) => [
    uniqueIndex('items_source_canonical_idx').on(t.sourceId, t.canonicalUrl),
    index('items_source_seen_idx').on(t.sourceId, t.firstSeenAt),
    index('items_source_sort_idx').on(t.sourceId, t.sortAt),
    index('items_sort_idx').on(t.sortAt, t.id),
    index('items_search_idx').using('gin', t.searchVector),
  ],
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    displayMode: text('display_mode').$type<DisplayMode>().notNull().default('teaser'),
    tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
    pushEnabled: boolean('push_enabled').notNull().default(true),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.sourceId] }),
    index('subscriptions_source_idx').on(t.sourceId),
  ],
);

export const apiTokens = pgTable(
  'api_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    prefix: text('prefix').notNull(),
    scopes: text('scopes').array().notNull(),
    lastUsedAt: ts('last_used_at'),
    revokedAt: ts('revoked_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('api_tokens_user_idx').on(t.userId)],
);

export const feedTokens = pgTable('feed_tokens', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(0),
  rotatedAt: ts('rotated_at').notNull().defaultNow(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const scrapeRuns = pgTable(
  'scrape_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    startedAt: ts('started_at').notNull(),
    finishedAt: ts('finished_at'),
    status: text('status').notNull(),
    itemCount: integer('item_count').notNull().default(0),
    newCount: integer('new_count').notNull().default(0),
    error: text('error'),
    durationMs: integer('duration_ms'),
  },
  (t) => [
    index('scrape_runs_source_started_idx').on(t.sourceId, t.startedAt),
    index('scrape_runs_started_at_idx').on(t.startedAt),
  ],
);

export type Source = typeof sources.$inferSelect;
export type Item = typeof items.$inferSelect;
export type NewItem = typeof items.$inferInsert;
export type Subscription = typeof subscriptions.$inferSelect;
export type ApiToken = typeof apiTokens.$inferSelect;
export type ScrapeRun = typeof scrapeRuns.$inferSelect;

export * from './auth-schema';

export const resourceSamples = pgTable(
  'resource_samples',
  {
  id: uuid('id').primaryKey().defaultRandom(),
  sampledAt: ts('sampled_at').notNull().defaultNow(),
  cpuPercent: doublePrecision('cpu_percent'),
  memUsed: bigint('mem_used', { mode: 'number' }).notNull().default(0),
  memLimit: bigint('mem_limit', { mode: 'number' }).notNull().default(0),
  diskUsed: bigint('disk_used', { mode: 'number' }).notNull().default(0),
  diskTotal: bigint('disk_total', { mode: 'number' }).notNull().default(0),
  heapUsed: bigint('heap_used', { mode: 'number' }).notNull().default(0),
  rss: bigint('rss', { mode: 'number' }).notNull().default(0),
  },
  (t) => [index('resource_samples_sampled_idx').on(t.sampledAt)],
);

export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(0),
  resetAt: ts('reset_at').notNull(),
});

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    failureCount: integer('failure_count').notNull().default(0),
    lastFailureAt: ts('last_failure_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('push_subscriptions_user_idx').on(t.userId)],
);

export type SourceSuggestionStatus = 'pending' | 'done' | 'denied';

export const sourceSuggestions = pgTable(
  'source_suggestions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    url: text('url').notNull(),
    homeUrl: text('home_url'),
    note: text('note'),
    status: text('status').$type<SourceSuggestionStatus>().notNull().default('pending'),
    adminNote: text('admin_note'),
    createdAt: ts('created_at').notNull().defaultNow(),
    reviewedAt: ts('reviewed_at'),
    reviewedBy: text('reviewed_by').references(() => user.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('source_suggestions_user_idx').on(t.userId),
    index('source_suggestions_status_idx').on(t.status),
  ],
);

export const userItemStates = pgTable(
  'user_item_states',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    savedAt: ts('saved_at'),
    readAt: ts('read_at'),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.itemId] }),
    index('user_item_states_user_saved_idx').on(t.userId, t.savedAt),
    index('user_item_states_item_idx').on(t.itemId),
  ],
);
