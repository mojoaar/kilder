export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { runMigrations } = await import('@/server/db/migrate');
  await runMigrations();
  const { encryptLegacySettingsSecrets } = await import('@/server/settings/service');
  await encryptLegacySettingsSecrets();
  const { seedSources } = await import('@/server/sources/scrape');
  await seedSources();
  if (process.env.SCHEDULER_ENABLED !== 'false') {
    const { startResourceSampler } = await import('@/server/system/stats');
    startResourceSampler();
    const { pruneRateLimits } = await import('@/server/api/rate-limit');
    void pruneRateLimits().catch(() => undefined);
    setInterval(() => void pruneRateLimits().catch(() => undefined), 6 * 3_600_000).unref();
    const { startScheduler } = await import('@/server/sources/scheduler');
    startScheduler();
  }
}
