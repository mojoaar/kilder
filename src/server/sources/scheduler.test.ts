import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { sources } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { dueSourceIds } from './health';
import { startScheduler, stopScheduler, tick } from './scheduler';

const now = new Date('2026-12-21T12:00:00Z');
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

async function makeSource(key: string, extra: Partial<typeof sources.$inferInsert> = {}) {
  const [row] = await db
    .insert(sources)
    .values({ key, name: key.toUpperCase(), url: `https://${key}.example`, ...extra })
    .returning();
  return row;
}

describe('scheduler', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await stopScheduler();
    await closeDb();
  });

  it('picks only enabled sources that are due', async () => {
    const due = await makeSource('due', { lastRunAt: minutesAgo(11) });
    await makeSource('fresh', { lastRunAt: minutesAgo(5) });
    await makeSource('never');
    await makeSource('off', { enabled: false });
    const ids = await dueSourceIds(now, 10);
    expect(ids).toContain(due.id);
    expect(ids).toContain((await db.select().from(sources).where(eq(sources.key, 'never')))[0]!.id);
    expect(ids).toHaveLength(2);
  });

  it('runs due sources through the runner and skips them on the next tick', async () => {
    const a = await makeSource('a');
    const b = await makeSource('b');
    await makeSource('c', { enabled: false });
    const ran: string[] = [];
    const runner = async (id: string) => {
      ran.push(id);
      await db.update(sources).set({ lastRunAt: now }).where(eq(sources.id, id));
      return { sourceId: id, status: 'ok' as const, itemCount: 1, newCount: 1, error: null };
    };

    const first = await tick(now, { intervalMinutes: 10, runner });
    expect(first).toHaveLength(2);
    expect(ran.sort()).toEqual([a.id, b.id].sort());

    const second = await tick(now, { intervalMinutes: 10, runner });
    expect(second).toHaveLength(0);

    const later = await tick(new Date(now.getTime() + 61_000), { intervalMinutes: 1, runner });
    expect(later).toHaveLength(2);
  });

  it('catches a throwing runner and keeps going', async () => {
    await makeSource('a');
    await makeSource('b');
    const results = await tick(now, {
      intervalMinutes: 10,
      runner: async (id) => {
        if (id) throw new Error('boom');
        throw new Error('unreachable');
      },
    });
    expect(results).toHaveLength(2);
    expect(results.every((r) => r.status === 'failed')).toBe(true);
  });

  it('continues after skipped rows and preserves their status', async () => {
    const a = await makeSource('a');
    const b = await makeSource('b');
    const results = await tick(now, {
      intervalMinutes: 10,
      runner: async (id) =>
        id === a.id
          ? { sourceId: id, status: 'skipped' as const, itemCount: 0, newCount: 0, error: 'already running' }
          : { sourceId: id, status: 'ok' as const, itemCount: 1, newCount: 1, error: null },
    });
    expect(results).toHaveLength(2);
    const byId = Object.fromEntries(results.map((r) => [r.sourceId, r]));
    expect(byId[a.id]).toMatchObject({ status: 'skipped', error: 'already running', itemCount: 0 });
    expect(byId[b.id]).toMatchObject({ status: 'ok' });
  });

  it('runs up to 4 due sources concurrently instead of sequentially', async () => {
    for (let i = 0; i < 6; i++) await makeSource(`p-${i}`);
    let active = 0;
    let maxActive = 0;
    const start = Date.now();
    const results = await tick(now, {
      intervalMinutes: 10,
      runner: async (id) => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 50));
        active--;
        return { sourceId: id, status: 'ok' as const, itemCount: 1, newCount: 1, error: null };
      },
    });
    const elapsed = Date.now() - start;
    expect(results).toHaveLength(6);
    expect(maxActive).toBe(4);
    expect(elapsed).toBeLessThan(220);
  });


  it('skips a scheduled tick while the previous tick is still running', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      let release: (() => void) | null = null;
      const runTick = () => {
        calls++;
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      };
      startScheduler({ tickMs: 1000, runTick });
      await vi.advanceTimersByTimeAsync(3500);
      expect(calls).toBe(1);
      release!();
      await vi.advanceTimersByTimeAsync(1000);
      expect(calls).toBe(2);
      release!();
      await vi.advanceTimersByTimeAsync(0);
      await stopScheduler();
    } finally {
      vi.useRealTimers();
    }
  });

  it('startScheduler is idempotent and stopScheduler clears the timer', async () => {
    const g = globalThis as { __kilderScheduler?: { timer: unknown } };
    startScheduler();
    const timer = g.__kilderScheduler?.timer;
    expect(timer).toBeTruthy();
    startScheduler();
    expect(g.__kilderScheduler?.timer).toBe(timer);
    await stopScheduler();
    expect(g.__kilderScheduler?.timer).toBeNull();
  });
});

describe('failing source retry backoff', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  it('retries failing sources after 1, 2, 4, 8 minutes capped at the interval', async () => {
    const due = await makeSource('retry-due', { lastRunAt: minutesAgo(2), consecutiveFailures: 2 });
    const fresh = await makeSource('retry-fresh', { lastRunAt: minutesAgo(1), consecutiveFailures: 2 });
    await makeSource('ok-fresh', { lastRunAt: minutesAgo(5), consecutiveFailures: 0 });
    const ids = await dueSourceIds(now, 10);
    expect(ids).toContain(due.id);
    expect(ids).not.toContain(fresh.id);
  });
});
