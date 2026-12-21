export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { runMigrations } = await import('@/server/db/migrate');
  await runMigrations();
  const { seedSources } = await import('@/server/sources/scrape');
  await seedSources();
  const { startScheduler } = await import('@/server/sources/scheduler');
  startScheduler();
}
