import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bootstrapWorker, stopWorker } from './worker';
import { closeDb } from './db';
import { stopScheduler } from './sources/scheduler';
import { logger } from './logger';

vi.mock('./db', () => ({ closeDb: vi.fn() }));
vi.mock('./sources/scheduler', () => ({ startScheduler: vi.fn(), stopScheduler: vi.fn() }));
vi.mock('./logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const baseDeps = {
  migrate: async () => undefined,
  seed: async () => undefined,
  encryptLegacy: async () => undefined,
  startSampler: () => undefined,
  stopSampler: async () => undefined,
  startScheduler: () => undefined,
  pruneRateLimits: async () => undefined,
};

describe('worker bootstrap', () => {
  beforeEach(() => {
    vi.mocked(closeDb).mockReset().mockResolvedValue(undefined);
    vi.mocked(stopScheduler).mockReset().mockResolvedValue(undefined);
    vi.mocked(logger.error).mockClear();
  });

  it('runs migrations, seeds and starts sampler and scheduler once', async () => {
    const calls: string[] = [];
    await bootstrapWorker({
      ...baseDeps,
      migrate: async () => void calls.push('migrate'),
      seed: async () => void calls.push('seed'),
      encryptLegacy: async () => void calls.push('encrypt'),
      startSampler: () => void calls.push('sampler'),
      stopSampler: async () => void calls.push('stop-sampler'),
      startScheduler: () => void calls.push('scheduler'),
      pruneRateLimits: async () => void calls.push('prune'),
    });
    expect(calls.slice(0, 4)).toEqual(['migrate', 'seed', 'encrypt', 'sampler']);
    expect(calls).toContain('scheduler');
    expect(calls).toContain('prune');
    await stopWorker();
    expect(calls).toContain('stop-sampler');
  });
});

describe('worker shutdown', () => {
  beforeEach(() => {
    vi.mocked(closeDb).mockReset().mockResolvedValue(undefined);
    vi.mocked(stopScheduler).mockReset().mockResolvedValue(undefined);
    vi.mocked(logger.error).mockClear();
  });

  it('clears timers, stops scheduler, drains sampler and prune, then closes the db', async () => {
    const calls: string[] = [];
    const samplerStop = deferred();
    const prune = deferred();

    vi.mocked(stopScheduler).mockImplementation(async () => {
      calls.push('scheduler-stop');
    });
    vi.mocked(closeDb).mockImplementation(async () => {
      calls.push('closeDb');
    });

    await bootstrapWorker({
      ...baseDeps,
      startSampler: () => void calls.push('sampler-start'),
      stopSampler: () => {
        calls.push('sampler-stop');
        return samplerStop.promise;
      },
      startScheduler: () => void calls.push('scheduler-start'),
      pruneRateLimits: () => {
        calls.push('prune');
        return prune.promise;
      },
    });

    const stopped = stopWorker();
    // Scheduler stopped and sampler drain requested before any DB close.
    await vi.waitFor(() => expect(calls).toContain('sampler-stop'));
    expect(calls).toContain('scheduler-stop');
    expect(calls).not.toContain('closeDb');

    samplerStop.resolve();
    await vi.waitFor(() => expect(calls).not.toContain('closeDb'));
    expect(calls).not.toContain('closeDb');

    prune.resolve();
    await stopped;
    expect(calls).toContain('closeDb');
    expect(calls.indexOf('scheduler-stop')).toBeLessThan(calls.indexOf('sampler-stop'));
    expect(calls.indexOf('sampler-stop')).toBeLessThan(calls.indexOf('closeDb'));
  });

  it('contains a rejected scheduler/sampler/prune and still closes the db', async () => {
    vi.mocked(stopScheduler).mockRejectedValue(new Error('scheduler stop boom'));
    vi.mocked(closeDb).mockImplementation(async () => undefined);

    await bootstrapWorker({
      ...baseDeps,
      stopSampler: async () => {
        throw new Error('sampler stop boom');
      },
      pruneRateLimits: async () => {
        throw new Error('prune boom');
      },
    });
    // Let the fire-and-forget prune settle (logged, contained) before stop.
    await new Promise((r) => setTimeout(r, 0));

    await expect(stopWorker()).rejects.toThrow('scheduler stop boom');
    expect(closeDb).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalled();
  });
});
