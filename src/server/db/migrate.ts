import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { db } from './index';
import { withDbLock } from './locks';

/**
 * Applies pending migrations. Called on server boot from `src/instrumentation.ts`;
 * a failure aborts the start rather than serving an old schema.
 * The whole check+migrate runs under a cross-process advisory lock so multiple web
 * instances or a concurrent `db:migrate` CLI serialize instead of racing DDL.
 */
export async function runMigrations(): Promise<void> {
  const result = await withDbLock('database:migrate', async () => {
    await migrate(db, { migrationsFolder: 'db/migrations' });
  });
  if (!result.acquired) {
    // A silent no-op here would let boot/seed proceed against an un-migrated schema.
    throw new Error('migration lock not acquired within timeout; aborting migration');
  }
}
