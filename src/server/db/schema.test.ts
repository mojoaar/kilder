import { afterAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { client, closeDb, db } from './index';
import { runMigrations } from './migrate';
import { items, sources } from './schema';
import { resetDb } from '@/test/db';

// Maintenance database disposable schemas are created from and dropped against. The
// `postgres` database always exists and the kilder role is a superuser.
const ADMIN_URL = 'postgres://kilder:kilder@127.0.0.1:5433/postgres';
const MIGRATION_COUNT = 20;

const CHILD_INDEXES = [
  { name: 'subscriptions_source_idx', column: 'source_id' },
  { name: 'user_item_states_item_idx', column: 'item_id' },
  { name: 'scrape_runs_started_at_idx', column: 'started_at' },
] as const;

async function indexDefs(sql: Sql): Promise<Map<string, string>> {
  const rows = (await sql.unsafe(
    `select indexname, indexdef from pg_indexes where indexname = any($1::text[])`,
    [CHILD_INDEXES.map((i) => i.name)],
  )) as { indexname: string; indexdef: string }[];
  return new Map(rows.map((r) => [r.indexname, r.indexdef]));
}

function expectChildIndexes(defs: Map<string, string>): void {
  for (const { name, column } of CHILD_INDEXES) {
    const def = defs.get(name);
    expect(def, `index ${name} should exist`).toBeDefined();
    expect(def).toContain(`CREATE INDEX ${name}`);
    expect(def).toContain(`(${column})`);
  }
}

describe('schema', () => {
  afterAll(async () => {
    await closeDb();
  });

  it('migrates and enforces unique canonical url per source', async () => {
    await runMigrations();
    await resetDb();
    const [source] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://www.dr.dk/nyheder' })
      .returning();
    expect(source.id).toBeTruthy();

    const row = {
      sourceId: source.id,
      title: 'Hello',
      url: 'https://www.dr.dk/nyheder/1',
      canonicalUrl: 'https://www.dr.dk/nyheder/1',
    };
    const first = await db.insert(items).values(row).onConflictDoNothing().returning();
    const second = await db.insert(items).values(row).onConflictDoNothing().returning();
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(0);

    const [found] = await db.select().from(items).where(eq(items.sourceId, source.id));
    expect(found.title).toBe('Hello');
  });

  it('adds enrichment attempt columns (nullable timestamp, counted default zero)', async () => {
    await runMigrations();
    await resetDb();
    const cols = (await client.unsafe(
      `select column_name, is_nullable, data_type, column_default
         from information_schema.columns
        where table_schema = 'public' and table_name = 'items'
          and column_name in ('enrichment_attempted_at', 'enrichment_attempt_count')
        order by column_name`,
    )) as { column_name: string; is_nullable: string; data_type: string; column_default: string | null }[];
    expect(cols).toHaveLength(2);
    const byName = Object.fromEntries(cols.map((c) => [c.column_name, c]));
    expect(byName.enrichment_attempted_at).toMatchObject({
      is_nullable: 'YES',
      data_type: 'timestamp with time zone',
    });
    expect(byName.enrichment_attempt_count).toMatchObject({ is_nullable: 'NO', data_type: 'integer' });
    expect(byName.enrichment_attempt_count.column_default).toMatch(/^0$/);

    const [source] = await db
      .insert(sources)
      .values({ key: 'enr', name: 'Enr', url: 'https://enr.example' })
      .returning();
    const [row] = await db
      .insert(items)
      .values({ sourceId: source.id, title: 'T', url: 'https://enr.example/1', canonicalUrl: 'https://enr.example/1' })
      .returning();
    expect(row.enrichmentAttemptedAt).toBeNull();
    expect(row.enrichmentAttemptCount).toBe(0);
  });

  it('creates the foreign-key child indexes on the existing schema', async () => {
    await runMigrations();
    expectChildIndexes(await indexDefs(client));
  });

  it('creates the foreign-key child indexes on a fresh database', async () => {
    const admin = postgres(ADMIN_URL, { max: 1 });
    const dbName = `schema_index_${process.pid}_${Date.now().toString(36)}`;
    try {
      await admin.unsafe(`CREATE DATABASE "${dbName}"`);
      const url = `postgres://kilder:kilder@127.0.0.1:5433/${dbName}`;
      const sql = postgres(url, { max: 1 });
      try {
        await migrate(drizzle(sql), { migrationsFolder: 'db/migrations' });
        const [count] = (await sql.unsafe(
          'select count(*)::int as n from drizzle.__drizzle_migrations',
        )) as { n: number }[];
        expect(count.n).toBe(MIGRATION_COUNT);
        expectChildIndexes(await indexDefs(sql as unknown as Sql));
      } finally {
        await sql.end({ timeout: 2 });
      }
    } finally {
      await admin.unsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`).catch(() => {});
      await admin.end({ timeout: 2 });
    }
  });
});
