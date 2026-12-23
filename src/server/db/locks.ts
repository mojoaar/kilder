import type { ReservedSql } from 'postgres';
import { client } from './index';
import { logger } from '../logger';

/** A lock was either acquired (and `fn` ran to completion) or not. */
export type DbLockResult<T> = { acquired: true; value: T } | { acquired: false };

export type WithDbLockOptions = {
  /** Block until the lock is free (default), or fail fast with `{ acquired: false }`. */
  wait?: boolean;
  /** How long a blocking acquisition waits before giving up. Default 30s. */
  timeoutMs?: number;
};

const LOCK_TIMEOUT_CODE = '55P03';

/**
 * Runs `fn` while holding a session-level PostgreSQL advisory lock named `name`, on one
 * reserved connection so the lock is held for the whole callback. `wait: false` tries once
 * with `pg_try_advisory_lock`; `wait: true` (default) blocks up to `timeoutMs` and returns
 * `{ acquired: false }` without running `fn` if it cannot acquire in time.
 *
 * The key is `hashtextextended(name, 0)` computed server-side; `name` is always a bound
 * parameter and never interpolated into a query identifier.
 */
export async function withDbLock<T>(
  name: string,
  fn: () => Promise<T>,
  options: WithDbLockOptions = {},
): Promise<DbLockResult<T>> {
  const { wait = true, timeoutMs = 30_000 } = options;

  const reserved = await client.reserve();
  try {
    const acquired = wait
      ? await acquireBlocking(reserved, name, timeoutMs)
      : await tryAcquire(reserved, name);

    if (!acquired) {
      return { acquired: false };
    }

    try {
      const value = await fn();
      return { acquired: true, value };
    } finally {
      await unlock(reserved, name);
    }
  } finally {
    reserved.release();
  }
}

async function acquireBlocking(
  reserved: ReservedSql,
  name: string,
  timeoutMs: number,
): Promise<boolean> {
  // lock_timeout aborts the blocked pg_advisory_lock; reset it afterwards so the pooled
  // connection does not leak the timeout to its next borrower.
  await reserved.unsafe(`select set_config('lock_timeout', $1, false)`, [`${timeoutMs}ms`]);
  try {
    await reserved.unsafe(`select pg_advisory_lock(hashtextextended($1, 0))`, [name]);
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === LOCK_TIMEOUT_CODE) {
      return false;
    }
    throw error;
  } finally {
    await reserved.unsafe(`select set_config('lock_timeout', '0', false)`).catch(() => {});
  }
}

async function tryAcquire(reserved: ReservedSql, name: string): Promise<boolean> {
  const [row] = await reserved.unsafe<{ acquired: boolean }[]>(
    `select pg_try_advisory_lock(hashtextextended($1, 0)) as acquired`,
    [name],
  );
  return row.acquired;
}

async function unlock(reserved: ReservedSql, name: string): Promise<void> {
  try {
    await reserved.unsafe(`select pg_advisory_unlock(hashtextextended($1, 0))`, [name]);
  } catch (error) {
    // A failed unlock means the session may still hold the lock; kill the backend so the
    // pool drops this connection instead of handing a still-locked session to someone else.
    logger.warn({ err: error, name }, 'advisory lock unlock failed; discarding connection');
    await reserved.unsafe(`select pg_terminate_backend(pg_backend_pid())`).catch(() => {});
  }
}
