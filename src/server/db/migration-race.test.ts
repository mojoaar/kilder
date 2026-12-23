import { spawn } from 'node:child_process';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';

// Maintenance database the disposable schema is created from and dropped against. The
// `postgres` database always exists (built-in) and the kilder role is a superuser.
const ADMIN_URL = 'postgres://kilder:kilder@127.0.0.1:5433/postgres';
const repoRoot = path.resolve(import.meta.dirname, '../../..');
const MIGRATION_COUNT = 19;

type ChildResult = { code: number | null; stdout: string; stderr: string };

function runChild(databaseUrl: string): Promise<ChildResult> {
  // The child reads only DATABASE_URL (via getEnv); everything else is inherited for
  // BETTER_AUTH_SECRET / APP_URL etc., so it never touches the real kilder/kilder_test.
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: databaseUrl };

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/migration-race-child.ts'], {
      cwd: repoRoot,
      env,
      stdio: 'pipe',
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk) => (stderr += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`timed out after ${ms}ms: ${label}`)), ms),
    ),
  ]);
}

let admin: ReturnType<typeof postgres> | null = null;
let dbName = '';

afterAll(async () => {
  if (admin && dbName) {
    // FORCE disconnects any lingering child connection so the drop always succeeds.
    await admin.unsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`).catch(() => {});
  }
  if (admin) {
    await admin.end({ timeout: 2 }).catch(() => {});
    admin = null;
  }
});

describe('migration race', () => {
  it('two processes migrating one disposable database serialize safely', async () => {
    admin = postgres(ADMIN_URL, { max: 1 });
    dbName = `migration_race_${process.pid}_${Date.now().toString(36)}`;
    await admin.unsafe(`CREATE DATABASE "${dbName}"`);

    const childUrl = `postgres://kilder:kilder@127.0.0.1:5433/${dbName}`;

    // Both start before either is awaited, maximising the chance they overlap.
    const [a, b] = await withTimeout(
      Promise.all([runChild(childUrl), runChild(childUrl)]),
      60_000,
      'migration race children',
    );

    expect(a.code, `child A stderr:\n${a.stderr}`).toBe(0);
    expect(b.code, `child B stderr:\n${b.stderr}`).toBe(0);

    // Exactly one pass applied the migrations: the loser re-checked Drizzle state after
    // acquiring the lock and applied nothing.
    const check = postgres(childUrl, { max: 1 });
    try {
      const [count] = await check.unsafe<{ n: number }[]>(
        'select count(*)::int as n from drizzle.__drizzle_migrations',
      );
      expect(count.n).toBe(MIGRATION_COUNT);

      // The resulting schema is valid and queryable.
      const [sources] = await check.unsafe<{ n: number }[]>(
        'select count(*)::int as n from sources',
      );
      expect(sources.n).toBe(0);
    } finally {
      await check.end({ timeout: 2 });
    }
  }, 90_000);
});
