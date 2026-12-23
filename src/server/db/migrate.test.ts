import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  withDbLock: vi.fn(),
  migrate: vi.fn(),
}));

vi.mock('./locks', () => ({ withDbLock: mocks.withDbLock }));
vi.mock('drizzle-orm/postgres-js/migrator', () => ({ migrate: mocks.migrate }));

import { runMigrations } from './migrate';

describe('runMigrations', () => {
  beforeEach(() => {
    mocks.withDbLock.mockReset();
    mocks.migrate.mockReset();
  });

  it('throws instead of silently succeeding when the migration lock is not acquired', async () => {
    mocks.withDbLock.mockResolvedValueOnce({ acquired: false });

    await expect(runMigrations()).rejects.toThrow('migration lock not acquired');

    expect(mocks.withDbLock).toHaveBeenCalledTimes(1);
    expect(mocks.migrate).not.toHaveBeenCalled();
  });

  it('runs the migration inside the lock when acquired', async () => {
    mocks.withDbLock.mockImplementationOnce(async (_name: string, fn: () => Promise<void>) => {
      await fn();
      return { acquired: true, value: undefined };
    });

    await expect(runMigrations()).resolves.toBeUndefined();

    expect(mocks.migrate).toHaveBeenCalledTimes(1);
    expect(mocks.migrate).toHaveBeenCalledWith(expect.anything(), {
      migrationsFolder: 'db/migrations',
    });
  });
});
