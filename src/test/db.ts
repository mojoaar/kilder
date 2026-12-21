import { client } from '@/server/db';

/** Empties every table between tests. Auth tables are added in Task 5. */
export async function resetDb(): Promise<void> {
  await client.unsafe(
    'TRUNCATE sources, items, subscriptions, api_tokens, feed_tokens, settings, scrape_runs RESTART IDENTITY CASCADE',
  );
}
