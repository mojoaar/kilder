import pino from 'pino';
import { getSettings } from '../settings/service';
import { dueSourceIds } from './health';
import { runSource, type ScrapeResult } from './scrape';

const log = pino({ name: 'scheduler' });
const TICK_MS = 60_000;
export const SCHEDULER_CONCURRENCY = 4;

type SchedulerState = {
  timer: NodeJS.Timeout | null;
  running: Promise<unknown> | null;
};

const globalStore = globalThis as typeof globalThis & { __kilderScheduler?: SchedulerState };

function state(): SchedulerState {
  globalStore.__kilderScheduler ??= { timer: null, running: null };
  return globalStore.__kilderScheduler;
}

export async function tick(
  now: Date = new Date(),
  deps: { intervalMinutes?: number; runner?: (id: string) => Promise<ScrapeResult> } = {},
): Promise<ScrapeResult[]> {
  const intervalMinutes = deps.intervalMinutes ?? (await getSettings()).scrapeIntervalMinutes;
  const runner = deps.runner ?? ((id: string) => runSource(id));
  const ids = await dueSourceIds(now, intervalMinutes);
  const results = new Array<ScrapeResult>(ids.length);
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const idx = next++;
      const id = ids[idx]!;
      try {
        results[idx] = await runner(id);
      } catch (error) {
        log.error({ err: error, sourceId: id }, 'scrape runner threw');
        results[idx] = {
          sourceId: id,
          status: 'failed',
          itemCount: 0,
          newCount: 0,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(SCHEDULER_CONCURRENCY, ids.length) }, () => worker()));
  return results;
}

export type SchedulerOptions = { tickMs?: number; runTick?: () => Promise<unknown> };

/** Starts the single in-process scheduler loop (idempotent across dev hot reloads). */
export function startScheduler(opts: SchedulerOptions = {}): void {
  const s = state();
  if (s.timer) return;
  const tickMs = opts.tickMs ?? TICK_MS;
  const runTick = opts.runTick ?? (() => tick());
  const run = () => {
    if (s.running) return;
    const current = runTick()
      .catch((error: unknown) => log.error({ err: error }, 'scheduler tick failed'))
      .finally(() => {
        if (s.running === current) s.running = null;
      });
    s.running = current;
  };
  run();
  s.timer = setInterval(run, tickMs);
  s.timer.unref();
  log.info({ tickMs }, 'scheduler started');
}

export async function stopScheduler(): Promise<void> {
  const s = state();
  if (s.timer) {
    clearInterval(s.timer);
    s.timer = null;
  }
  if (s.running) {
    await s.running.catch(() => undefined);
    s.running = null;
  }
}
