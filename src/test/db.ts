import { client } from '@/server/db';

/** Empties every table between tests. */
export async function resetDb(): Promise<void> {
  await client.unsafe(
    'TRUNCATE "user", "session", "account", "verification", "two_factor", sources, items, subscriptions, api_tokens, feed_tokens, settings, scrape_runs, resource_samples, rate_limits, push_subscriptions, source_suggestions, user_item_states RESTART IDENTITY CASCADE',
  );
}
