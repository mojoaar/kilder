// Spawned by src/server/db/migration-race.test.ts as two real Node processes racing
// runMigrations() against one disposable database. Reads DATABASE_URL from the child
// environment only; never touches a repo-root .env.
import { closeDb } from '../src/server/db/index';
import { runMigrations } from '../src/server/db/migrate';

async function main(): Promise<void> {
  try {
    await runMigrations();
    console.log('migrations applied');
  } catch (error) {
    console.error('migration failed', error);
    process.exitCode = 1;
  } finally {
    await closeDb().catch(() => {});
  }
}

void main();
