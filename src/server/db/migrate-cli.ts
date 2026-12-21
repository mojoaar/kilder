import { client } from './index';
import { runMigrations } from './migrate';

runMigrations()
  .then(async () => {
    console.log('migrations applied');
    await client.end();
  })
  .catch(async (error: unknown) => {
    console.error('migration failed', error);
    await client.end();
    process.exit(1);
  });
