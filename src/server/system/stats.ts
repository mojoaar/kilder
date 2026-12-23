import { mkdir, readFile, readdir, stat, statfs } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { asc, gte, lt, sql } from 'drizzle-orm';
import { db } from '../db';
import { resourceSamples } from '../db/schema';
import { getEnv } from '../env';
import { logger } from '../logger';

export type ContainerSnapshot = {
  available: boolean;
  cpuSource: 'container' | 'process' | null;
  cpuPercent: number | null;
  memUsed: number;
  memLimit: number | null;
  diskUsed: number;
  diskTotal: number;
  diskPath: string;
  heapUsed: number;
  heapTotal: number;
  rss: number;
  uptimeSeconds: number;
  nodeVersion: string;
  loadAvg: number[];
  sampledAt: string;
};

const DEFAULT_CGROUP_ROOT = '/sys/fs/cgroup';
const SAMPLE_RETENTION_DAYS = 7;
const SAMPLE_INTERVAL_MS = 60_000;

let previousCgroupCpu: { root: string; usage: number; at: number } | null = null;
let previousProcessCpu: { usage: NodeJS.CpuUsage; at: number } | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readCgroupNumber(root: string, file: string): Promise<number | null> {
  try {
    const raw = (await readFile(path.join(root, file), 'utf8')).trim();
    if (!raw || raw === 'max') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

async function readCgroupCpuUsec(root: string): Promise<number | null> {
  try {
    const text = await readFile(path.join(root, 'cpu.stat'), 'utf8');
    const match = text.match(/^usage_usec\s+(\d+)/m);
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

async function readDisk(target: string): Promise<{ used: number; total: number }> {
  try {
    await mkdir(target, { recursive: true });
    const stats = await statfs(target);
    const total = Number(stats.blocks) * Number(stats.bsize);
    const free = Number(stats.bavail) * Number(stats.bsize);
    return { used: Math.max(0, total - free), total };
  } catch {
    return { used: 0, total: 0 };
  }
}

export type SnapshotOptions = { cgroupRoot?: string; mediaDir?: string; sampleMs?: number };

export async function collectContainerSnapshot(opts: SnapshotOptions = {}): Promise<ContainerSnapshot> {
  const cgroupRoot = opts.cgroupRoot ?? process.env.CGROUP_ROOT ?? DEFAULT_CGROUP_ROOT;
  const mediaDir = path.resolve(/*turbopackIgnore: true*/ opts.mediaDir ?? getEnv().MEDIA_DIR);
  const sampleMs = opts.sampleMs ?? 120;
  const wantAt = Date.now();
  const cpuA = await readCgroupCpuUsec(cgroupRoot);
  const procA = process.cpuUsage();
  let cpuPercent: number | null = null;
  let cpuSource: ContainerSnapshot['cpuSource'] = null;
  const cgroupElapsed = previousCgroupCpu ? wantAt - previousCgroupCpu.at : 0;
  const canUsePreviousCgroup =
    cpuA !== null &&
    previousCgroupCpu !== null &&
    previousCgroupCpu.root === cgroupRoot &&
    cpuA >= previousCgroupCpu.usage &&
    cgroupElapsed >= 100 &&
    cgroupElapsed <= 120_000;
  const procElapsed = previousProcessCpu ? wantAt - previousProcessCpu.at : 0;
  const canUsePreviousProcess =
    cpuA === null &&
    previousProcessCpu !== null &&
    procElapsed >= 100 &&
    procElapsed <= 120_000;

  if (canUsePreviousCgroup && cpuA !== null && previousCgroupCpu) {
    cpuPercent = (100 * (cpuA - previousCgroupCpu.usage)) / (cgroupElapsed * 1000);
    cpuSource = 'container';
    previousCgroupCpu = { root: cgroupRoot, usage: cpuA, at: wantAt };
  } else if (canUsePreviousProcess && previousProcessCpu) {
    const delta = process.cpuUsage(previousProcessCpu.usage);
    cpuPercent = (100 * (delta.user + delta.system)) / (procElapsed * 1000);
    cpuSource = 'process';
    previousProcessCpu = { usage: procA, at: wantAt };
  } else {
    await sleep(sampleMs);
    const sampledAt = Date.now();
    const cpuB = await readCgroupCpuUsec(cgroupRoot);
    const procB = process.cpuUsage(procA);
    if (cpuA !== null && cpuB !== null && cpuB >= cpuA) {
      cpuPercent = (100 * (cpuB - cpuA)) / (sampleMs * 1000);
      cpuSource = 'container';
      previousCgroupCpu = { root: cgroupRoot, usage: cpuB, at: sampledAt };
    } else {
      // cgroup not available (e.g. macOS dev): report the Node process CPU instead of a fake 0.
      cpuPercent = (100 * (procB.user + procB.system)) / (sampleMs * 1000);
      cpuSource = 'process';
      previousProcessCpu = { usage: process.cpuUsage(), at: sampledAt };
    }
  }
  const memUsed = await readCgroupNumber(cgroupRoot, 'memory.current');
  const memLimitRaw = await readCgroupNumber(cgroupRoot, 'memory.max');
  const memLimit = memLimitRaw && memLimitRaw < 1e15 ? memLimitRaw : null;
  const available = cpuSource === 'container' || memUsed !== null;
  const memory = process.memoryUsage();
  const disk = await readDisk(mediaDir);
  return {
    available,
    cpuSource,
    cpuPercent,
    memUsed: memUsed ?? memory.rss,
    memLimit,
    diskUsed: disk.used,
    diskTotal: disk.total,
    diskPath: mediaDir,
    heapUsed: memory.heapUsed,
    heapTotal: memory.heapTotal,
    rss: memory.rss,
    uptimeSeconds: Math.round(process.uptime()),
    nodeVersion: process.version,
    loadAvg: os.loadavg(),
    sampledAt: new Date().toISOString(),
  };
}

export type TableStat = { name: string; sizeBytes: number; rowEstimate: number };
export type DbStats = {
  sizeBytes: number;
  connections: number;
  maxConnections: number;
  version: string;
  tables: TableStat[];
};

export async function collectDbStats(): Promise<DbStats> {
  const info = (await db.execute(sql`
    select pg_database_size(current_database())::bigint as size,
           current_setting('server_version') as version
  `)) as unknown as { size: string | number; version: string }[];
  const conns = (await db.execute(sql`
    select count(*)::int as current, current_setting('max_connections')::int as max
    from pg_stat_activity
    where datname = current_database()
  `)) as unknown as { current: number; max: number }[];
  const tables = (await db.execute(sql`
    select relname, pg_total_relation_size(relid)::bigint as size, n_live_tup::bigint as rows
    from pg_stat_user_tables
    order by pg_total_relation_size(relid) desc
    limit 10
  `)) as unknown as { relname: string; size: string | number; rows: string | number }[];
  const row = info[0];
  return {
    sizeBytes: Number(row?.size ?? 0),
    version: row?.version ?? '',
    connections: Number(conns[0]?.current ?? 0),
    maxConnections: Number(conns[0]?.max ?? 0),
    tables: tables.map((t) => ({
      name: t.relname,
      sizeBytes: Number(t.size),
      rowEstimate: Number(t.rows),
    })),
  };
}

export type ResourceSampleRow = typeof resourceSamples.$inferSelect;

export async function sampleResources(now: Date = new Date()): Promise<ContainerSnapshot> {
  const snapshot = await collectContainerSnapshot();
  await db.insert(resourceSamples).values({
    sampledAt: now,
    cpuPercent: snapshot.cpuPercent,
    memUsed: snapshot.memUsed,
    memLimit: snapshot.memLimit ?? 0,
    diskUsed: snapshot.diskUsed,
    diskTotal: snapshot.diskTotal,
    heapUsed: snapshot.heapUsed,
    rss: snapshot.rss,
  });
  const cutoff = new Date(now.getTime() - SAMPLE_RETENTION_DAYS * 86_400_000);
  await db.delete(resourceSamples).where(lt(resourceSamples.sampledAt, cutoff));
  return snapshot;
}

export async function listResourceSamples(hours = 24): Promise<ResourceSampleRow[]> {
  const since = new Date(Date.now() - hours * 3_600_000);
  return db
    .select()
    .from(resourceSamples)
    .where(gte(resourceSamples.sampledAt, since))
    .orderBy(asc(resourceSamples.sampledAt))
    .limit(2000);
}

type SamplerState = { timer: NodeJS.Timeout | null; running: Promise<unknown> | null };
const globalStore = globalThis as typeof globalThis & { __kilderSampler?: SamplerState };

export type SamplerOptions = { intervalMs?: number; sample?: () => Promise<unknown> };

export function startResourceSampler(opts: SamplerOptions = {}): void {
  const state = (globalStore.__kilderSampler ??= { timer: null, running: null });
  if (state.timer) return;
  const intervalMs = opts.intervalMs ?? SAMPLE_INTERVAL_MS;
  const sample = opts.sample ?? sampleResources;
  const run = () => {
    if (state.running) return;
    const current = sample()
      .catch((error: unknown) => {
        logger.error({ err: error }, 'resource sample failed');
      })
      .finally(() => {
        if (state.running === current) state.running = null;
      });
    state.running = current;
  };
  run();
  state.timer = setInterval(run, intervalMs);
  state.timer.unref();
}

export async function stopResourceSampler(): Promise<void> {
  const state = globalStore.__kilderSampler;
  if (!state) return;
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  if (state.running) {
    const running = state.running;
    await running.catch(() => undefined);
    if (state.running === running) state.running = null;
  }
}

const FOOTPRINT_TTL_MS = 5 * 60_000;
const APP_SKIP_NAMES = new Set([
  '.git',
  'tmp',
  'coverage',
  '.superpowers',
  'test-results',
  'playwright-report',
]);
const MAX_WALK_ENTRIES = 150_000;
type FootprintCache = { key: string; at: number; appBytes: number; mediaBytes: number; mailBytes: number };
let footprintCache: FootprintCache | null = null;

async function measureDirectory(
  root: string,
  skipNames: Set<string> = new Set(),
  skipPaths: Set<string> = new Set(),
  maxEntries = MAX_WALK_ENTRIES,
): Promise<number> {
  let total = 0;
  let seen = 0;
  const walk = async (dir: string) => {
    if (seen >= maxEntries || skipPaths.has(dir)) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const subdirs: string[] = [];
    const filePaths: string[] = [];
    for (const entry of entries) {
      if (seen >= maxEntries) break;
      seen++;
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (skipNames.has(entry.name) || skipPaths.has(fullPath)) continue;
        subdirs.push(fullPath);
      } else if (entry.isFile()) {
        filePaths.push(fullPath);
      }
    }
    if (filePaths.length > 0) {
      const sizes = await Promise.all(
        filePaths.map(async (fp) => {
          try {
            return (await stat(fp)).size;
          } catch {
            return 0;
          }
        }),
      );
      for (const s of sizes) total += s;
    }
    for (const sub of subdirs) {
      if (seen >= maxEntries) break;
      await walk(sub);
    }
  };
  await walk(root);
  return total;
}

export type AppFootprint = {
  appBytes: number;
  mediaBytes: number;
  mailBytes: number;
  dbBytes: number;
  totalBytes: number;
  appPath: string;
};

export type FootprintDirs = {
  appDir?: string;
  mediaDir?: string;
  mailDir?: string;
};

/** Measures what Kilder itself stores: standalone app files, media, mail and the database. */
export async function collectAppFootprint(dbBytes: number, dirs?: FootprintDirs): Promise<AppFootprint> {
  const env = getEnv();
  const appPath = path.resolve(/*turbopackIgnore: true*/ dirs?.appDir ?? process.cwd());
  const mediaPath = path.resolve(/*turbopackIgnore: true*/ dirs?.mediaDir ?? env.MEDIA_DIR);
  const mailPath = path.resolve(/*turbopackIgnore: true*/ dirs?.mailDir ?? env.MAIL_DIR);
  const cacheKey = `${appPath}\0${mediaPath}\0${mailPath}`;
  const now = Date.now();
  if (!footprintCache || footprintCache.key !== cacheKey || now - footprintCache.at > FOOTPRINT_TTL_MS) {
    const excludedSubtrees = new Set([mediaPath, mailPath]);
    const appSkipNames =
      !dirs?.appDir && env.NODE_ENV !== 'production'
        ? new Set([...APP_SKIP_NAMES, 'node_modules'])
        : APP_SKIP_NAMES;
    const [appBytes, mediaBytes, mailBytes] = await Promise.all([
      measureDirectory(appPath, appSkipNames, excludedSubtrees, MAX_WALK_ENTRIES),
      measureDirectory(mediaPath, new Set(), new Set(), MAX_WALK_ENTRIES),
      measureDirectory(mailPath, new Set(), new Set(), MAX_WALK_ENTRIES),
    ]);
    footprintCache = { key: cacheKey, at: now, appBytes, mediaBytes, mailBytes };
  }
  const { appBytes, mediaBytes, mailBytes } = footprintCache;
  return {
    appBytes,
    mediaBytes,
    mailBytes,
    dbBytes,
    totalBytes: appBytes + mediaBytes + mailBytes + dbBytes,
    appPath,
  };
}
