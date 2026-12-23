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
  await withDbLock('database:migrate', async () => {
    await migrate(db, { migrationsFolder: 'db/migrations' });
  });
}
