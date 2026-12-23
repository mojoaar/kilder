import { runMigrations } from './db/migrate';
import { closeDb } from './db';
import { seedSources } from './sources/scrape';
import { encryptLegacySettingsSecrets } from './settings/service';
import { startResourceSampler, stopResourceSampler } from './system/stats';
import { startScheduler, stopScheduler } from './sources/scheduler';
import { pruneRateLimits } from './api/rate-limit';
import { logger } from './logger';

export type WorkerDeps = {
  migrate: () => Promise<void>;
  seed: () => Promise<void>;
  encryptLegacy: () => Promise<void>;
  startSampler: () => void;
  stopSampler: () => Promise<void>;
  startScheduler: () => void;
  pruneRateLimits: () => Promise<void>;
};

const defaultDeps: WorkerDeps = {
  migrate: runMigrations,
  seed: seedSources,
  encryptLegacy: encryptLegacySettingsSecrets,
  startSampler: startResourceSampler,
  stopSampler: stopResourceSampler,
  startScheduler,
  pruneRateLimits,
};

const PRUNE_INTERVAL_MS = 6 * 3_600_000;

let pruneTimer: NodeJS.Timeout | null = null;
let runningPrune: Promise<unknown> | null = null;
let activeDeps: WorkerDeps = defaultDeps;

function runPrune(): void {
  if (runningPrune) return;
  const current = activeDeps
    .pruneRateLimits()
    .catch((error: unknown) => {
      logger.error({ err: error }, 'rate-limit prune failed');
    })
    .finally(() => {
      if (runningPrune === current) runningPrune = null;
    });
  runningPrune = current;
}

export async function bootstrapWorker(deps: WorkerDeps = defaultDeps): Promise<void> {
  activeDeps = deps;
  await deps.migrate();
  await deps.seed();
  await deps.encryptLegacy();
  deps.startSampler();
  runPrune();
  if (pruneTimer) clearInterval(pruneTimer);
  pruneTimer = setInterval(runPrune, PRUNE_INTERVAL_MS);
  pruneTimer.unref();
  deps.startScheduler();
}

export async function stopWorker(): Promise<void> {
  if (pruneTimer) {
    clearInterval(pruneTimer);
    pruneTimer = null;
  }
  let error: unknown = null;
  try {
    await stopScheduler();
  } catch (err) {
    error = err;
    logger.error({ err }, 'scheduler stop failed');
  }
  try {
    await activeDeps.stopSampler();
  } catch (err) {
    if (error === null) error = err;
    logger.error({ err }, 'sampler stop failed');
  }
  if (runningPrune) {
    const pending = runningPrune;
    await pending;
    if (runningPrune === pending) runningPrune = null;
  }
  try {
    await closeDb();
  } catch (err) {
    if (error === null) error = err;
    logger.error({ err }, 'closeDb failed');
  }
  if (error !== null) throw error;
}
