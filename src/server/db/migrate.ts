import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { db } from './index';

/**
 * Applies pending migrations. Called on server boot from `src/instrumentation.ts`;
 * a failure aborts the start rather than serving an old schema.
 * shortcut: single web instance, so no cross-replica migration lock beyond drizzle's own.
 */
export async function runMigrations(): Promise<void> {
  await migrate(db, { migrationsFolder: 'db/migrations' });
}
