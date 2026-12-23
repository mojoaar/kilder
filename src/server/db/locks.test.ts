import { afterAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { withDbLock } from './locks';
import { closeDb } from './index';

// Independent verification clients (separate pool from the app client) are tracked so they
// are always ended, leaving no stray connections behind.
const probes: ReturnType<typeof postgres>[] = [];

function probe(): ReturnType<typeof postgres> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  probes.push(sql);
  return sql;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`timed out after ${ms}ms: ${label}`)), ms),
    ),
  ]);
}

/** Terminates the backend holding the advisory lock for `name`, then waits for it to go. */
async function terminateAdvisoryHolder(
  sql: ReturnType<typeof postgres>,
  name: string,
): Promise<void> {
  const [row] = await sql.unsafe<{ pid: number }[]>(
    `select l.pid
     from pg_locks l
     where l.locktype = 'advisory'
       and l.classid::bigint = ((hashtextextended($1, 0) >> 32) & 4294967295)
       and l.objid::bigint = (hashtextextended($1, 0) & 4294967295)
       and l.pid <> pg_backend_pid()`,
    [name],
  );
  if (!row) throw new Error(`no backend holds advisory lock ${name}`);
  await sql.unsafe('select pg_terminate_backend($1)', [row.pid]);

  // Wait until the backend is actually gone so the reserved connection's socket is closed
  // before the callback returns and unlock runs pg_advisory_unlock against it.
  const deadline = Date.now() + 5000;
  for (;;) {
    const [count] = await sql.unsafe<{ n: number }[]>(
      'select count(*)::int as n from pg_stat_activity where pid = $1',
      [row.pid],
    );
    if (count.n === 0) return;
    if (Date.now() > deadline) throw new Error(`backend ${row.pid} did not terminate in time`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

afterAll(async () => {
  await Promise.allSettled(probes.map((p) => p.end({ timeout: 2 })));
  await closeDb();
});

describe('withDbLock', () => {
  it('holds an exclusive lock, releases it, and reacquires', async () => {
    let entered!: () => void;
    const enteredPromise = new Promise<void>((r) => (entered = r));
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));

    const first = withDbLock('lock:exclusive', async () => {
      entered();
      await held;
      return 1;
    });
    await enteredPromise;

    // A second session cannot acquire the same key while the first holds it.
    const sql = probe();
    const [row] = await sql.unsafe<{ ok: boolean }[]>(
      `select pg_try_advisory_lock(hashtextextended($1, 0)) as ok`,
      ['lock:exclusive'],
    );
    expect(row.ok).toBe(false);

    // Non-blocking acquisition from the app client returns { acquired: false }.
    const blocked = await withDbLock('lock:exclusive', async () => 2, { wait: false });
    expect(blocked).toEqual({ acquired: false });

    release();
    await expect(first).resolves.toEqual({ acquired: true, value: 1 });

    // After release, the lock is free again.
    const reacquired = await withDbLock('lock:exclusive', async () => 2, { wait: false });
    expect(reacquired).toEqual({ acquired: true, value: 2 });
  });

  it('releases both the lock and the reserved connection when the callback rejects', async () => {
    // 12 concurrent rejecting callbacks (pool max 10) would hang if a reservation leaked.
    const results = await withTimeout(
      Promise.allSettled(
        Array.from({ length: 12 }, (_, i) =>
          withDbLock(`lock:reject:${i}`, async () => {
            throw new Error('boom');
          }),
        ),
      ),
      15_000,
      'callback-rejection connection release',
    );

    for (const r of results) {
      expect(r.status).toBe('rejected');
    }

    // The key used above is free again: the unlock ran on the rejecting path.
    const reacquired = await withDbLock('lock:reject:0', async () => 'ok', { wait: false });
    expect(reacquired).toEqual({ acquired: true, value: 'ok' });
  });

  it('wait:false returns { acquired: false } immediately instead of waiting', async () => {
    let entered!: () => void;
    const enteredPromise = new Promise<void>((r) => (entered = r));
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));

    const first = withDbLock('lock:nonblocking', async () => {
      entered();
      await held;
      return 1;
    });
    await enteredPromise;

    const started = Date.now();
    const blocked = await withDbLock('lock:nonblocking', async () => 2, { wait: false });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(blocked).toEqual({ acquired: false });

    release();
    await first;
  });

  it('wait:true times out without running the callback and frees its reservation', async () => {
    let entered!: () => void;
    const enteredPromise = new Promise<void>((r) => (entered = r));
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));

    const first = withDbLock('lock:timeout', async () => {
      entered();
      await held;
      return 1;
    });
    await enteredPromise;

    let callbackRan = false;
    const started = Date.now();
    const blocked = await withDbLock(
      'lock:timeout',
      async () => {
        callbackRan = true;
        return 2;
      },
      { wait: true, timeoutMs: 300 },
    );
    const elapsed = Date.now() - started;

    expect(blocked).toEqual({ acquired: false });
    expect(callbackRan).toBe(false);
    expect(elapsed).toBeGreaterThanOrEqual(250);
    expect(elapsed).toBeLessThan(5000);

    release();
    await expect(first).resolves.toEqual({ acquired: true, value: 1 });

    // The holder still held the lock after the loser timed out, and can reacquire cleanly.
    const reacquired = await withDbLock('lock:timeout', async () => 2, { wait: false });
    expect(reacquired).toEqual({ acquired: true, value: 2 });
  });

  it('leaves no lingering advisory lock after release', async () => {
    await withDbLock('lock:cleanup', async () => 'done', { wait: false });

    // A fresh session can acquire the key: the unlock ran and no pooled session holds it.
    const sql = probe();
    const [row] = await sql.unsafe<{ ok: boolean }[]>(
      `select pg_try_advisory_lock(hashtextextended($1, 0)) as ok`,
      ['lock:cleanup'],
    );
    expect(row.ok).toBe(true);
    await sql.unsafe(`select pg_advisory_unlock(hashtextextended($1, 0))`, ['lock:cleanup']);
  });

  it('discards a broken connection when unlock fails and keeps the pool usable', async () => {
    const sql = probe();

    // The callback kills the reserved connection's backend, so the pg_advisory_unlock in
    // the unlock path runs against a dead connection and fails.
    const result = await withDbLock('lock:unlockfail', async () => {
      await terminateAdvisoryHolder(sql, 'lock:unlockfail');
      return 'ok';
    });

    // Callback result survives the unlock failure (unlock is logged, not rethrown).
    expect(result).toEqual({ acquired: true, value: 'ok' });

    // The advisory lock died with its backend; the same key is immediately reacquirable.
    const reacquired = await withDbLock('lock:unlockfail', async () => 'again', { wait: false });
    expect(reacquired).toEqual({ acquired: true, value: 'again' });

    // No surviving backend still holds the key: a fresh session acquires it freely.
    const [row] = await sql.unsafe<{ ok: boolean }[]>(
      `select pg_try_advisory_lock(hashtextextended($1, 0)) as ok`,
      ['lock:unlockfail'],
    );
    expect(row.ok).toBe(true);
    await sql.unsafe(`select pg_advisory_unlock(hashtextextended($1, 0))`, ['lock:unlockfail']);
  });
});
