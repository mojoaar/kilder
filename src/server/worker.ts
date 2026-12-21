import { runMigrations } from './db/migrate';
import { closeDb } from './db';
import { seedSources } from './sources/scrape';
import { encryptLegacySettingsSecrets } from './settings/service';
import { startResourceSampler } from './system/stats';
import { startScheduler, stopScheduler } from './sources/scheduler';
import { pruneRateLimits } from './api/rate-limit';

export type WorkerDeps = {
  migrate: () => Promise<void>;
  seed: () => Promise<void>;
  encryptLegacy: () => Promise<void>;
  startSampler: () => void;
  startScheduler: () => void;
  pruneRateLimits: () => Promise<void>;
};

const defaultDeps: WorkerDeps = {
  migrate: runMigrations,
  seed: seedSources,
  encryptLegacy: encryptLegacySettingsSecrets,
  startSampler: startResourceSampler,
  startScheduler,
  pruneRateLimits,
};

let pruneTimer: NodeJS.Timeout | null = null;

export async function bootstrapWorker(deps: WorkerDeps = defaultDeps): Promise<void> {
  await deps.migrate();
  await deps.seed();
  await deps.encryptLegacy();
  deps.startSampler();
  void deps.pruneRateLimits().catch(() => undefined);
  if (pruneTimer) clearInterval(pruneTimer);
  pruneTimer = setInterval(() => void deps.pruneRateLimits().catch(() => undefined), 6 * 3_600_000);
  pruneTimer.unref();
  deps.startScheduler();
}

export async function stopWorker(): Promise<void> {
  if (pruneTimer) {
    clearInterval(pruneTimer);
    pruneTimer = null;
  }
  await stopScheduler();
  await closeDb();
}
