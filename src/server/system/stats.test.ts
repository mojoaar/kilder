import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/server/db';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { collectAppFootprint, collectContainerSnapshot, collectDbStats, listResourceSamples, sampleResources } from './stats';

describe('system stats', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('reads cgroup container cpu and memory when available', async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'kilder-cgroup-'));
    writeFileSync(path.join(root, 'memory.current'), '104857600\n');
    writeFileSync(path.join(root, 'memory.max'), 'max\n');
    writeFileSync(path.join(root, 'cpu.stat'), 'usage_usec 100000\n');
    const media = mkdtempSync(path.join(os.tmpdir(), 'kilder-media-'));
    const snapshot = await collectContainerSnapshot({ cgroupRoot: root, mediaDir: media, sampleMs: 1 });
    expect(snapshot.available).toBe(true);
    expect(snapshot.memUsed).toBe(104857600);
    expect(snapshot.memLimit).toBeNull();
    expect(snapshot.cpuPercent).toBeGreaterThanOrEqual(0);
    expect(snapshot.diskTotal).toBeGreaterThan(0);
    expect(snapshot.rss).toBeGreaterThan(0);
  });

  it('falls back to process CPU when cgroup stats are unavailable', async () => {
    const snapshot = await collectContainerSnapshot({ cgroupRoot: '/nonexistent-cgroup-root', sampleMs: 5 });
    expect(snapshot.available).toBe(false);
    expect(snapshot.cpuSource).toBe('process');
    expect(snapshot.cpuPercent).not.toBeNull();
  });

  it('collects database size, connections and table stats', async () => {
    const stats = await collectDbStats();
    expect(stats.sizeBytes).toBeGreaterThan(0);
    expect(stats.connections).toBeGreaterThan(0);
    expect(stats.maxConnections).toBeGreaterThan(0);
    expect(stats.tables.some((t) => t.name === 'items')).toBe(true);
  });

  it('stores resource samples and lists them by time', async () => {
    const now = new Date();
    await sampleResources(new Date(now.getTime() - 60_000));
    await sampleResources(now);
    const samples = await listResourceSamples(1);
    expect(samples.length).toBeGreaterThanOrEqual(2);
    expect(samples[0]!.sampledAt.getTime()).toBeLessThanOrEqual(samples[samples.length - 1]!.sampledAt.getTime());
    expect(samples[samples.length - 1]!.heapUsed).toBeGreaterThan(0);
  });
});

describe('app footprint', () => {
  it('combines app, media, mail and database sizes', async () => {
    const footprint = await collectAppFootprint(1234);
    expect(footprint.dbBytes).toBe(1234);
    expect(footprint.appBytes).toBeGreaterThanOrEqual(0);
    expect(footprint.totalBytes).toBe(footprint.appBytes + footprint.mediaBytes + footprint.mailBytes + footprint.dbBytes);
  });
});
