import { describe, expect, it } from 'vitest';
import { bootstrapWorker, stopWorker } from './worker';

describe('worker bootstrap', () => {
  it('runs migrations, seeds and starts sampler and scheduler once', async () => {
    const calls: string[] = [];
    await bootstrapWorker({
      migrate: async () => void calls.push('migrate'),
      seed: async () => void calls.push('seed'),
      encryptLegacy: async () => void calls.push('encrypt'),
      startSampler: () => void calls.push('sampler'),
      startScheduler: () => void calls.push('scheduler'),
      pruneRateLimits: async () => void calls.push('prune'),
    });
    expect(calls.slice(0, 4)).toEqual(['migrate', 'seed', 'encrypt', 'sampler']);
    expect(calls).toContain('scheduler');
    expect(calls).toContain('prune');
    await stopWorker();
  });
});
