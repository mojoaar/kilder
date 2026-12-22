import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createUserByAdmin } from '@/server/auth/admin';
import { getAuth } from '@/server/auth/auth';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { GET } from './route';

const APP = 'http://localhost:3000';

async function signInCookie(email: string, password: string): Promise<string> {
  const res = await getAuth().handler(
    new Request(new URL('/api/auth/sign-in/email', APP), {
      method: 'POST',
      headers: { origin: APP, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  );
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

describe('GET /api/metrics', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    delete process.env.METRICS_TOKEN;
  });
  afterAll(async () => {
    delete process.env.METRICS_TOKEN;
    await closeDb();
  });

  it('rejects unauthenticated requests and wrong bearer tokens with 401', async () => {
    const unauth = await GET(new Request(`${APP}/api/metrics`));
    expect(unauth.status).toBe(401);

    process.env.METRICS_TOKEN = 'secret-metrics-token';
    const bad = await GET(
      new Request(`${APP}/api/metrics`, {
        headers: { authorization: 'Bearer wrong-token' },
      }),
    );
    expect(bad.status).toBe(401);
  });

  it('rejects non-admin sessions with 403 and serves Prometheus metrics to admin or METRICS_TOKEN', async () => {
    const [seedAdmin] = await db
      .insert(user)
      .values({ id: 'seed-admin', name: 'Seed', email: 'seed@example.test', emailVerified: true, role: 'admin' })
      .returning();
    await createUserByAdmin(seedAdmin!.id, {
      name: 'Admin',
      email: 'admin@example.test',
      password: 'password123',
      role: 'admin',
    });
    await createUserByAdmin(seedAdmin!.id, {
      name: 'Member',
      email: 'user@example.test',
      password: 'password123',
      role: 'user',
    });

    const userCookie = await signInCookie('user@example.test', 'password123');
    const forbidden = await GET(new Request(`${APP}/api/metrics`, { headers: { cookie: userCookie } }));
    expect(forbidden.status).toBe(403);

    const adminCookie = await signInCookie('admin@example.test', 'password123');
    const res = await GET(new Request(`${APP}/api/metrics`, { headers: { cookie: adminCookie } }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    const body = await res.text();
    expect(body).toMatch(/kilder_info\{version="[^"]+"\} 1/);
    expect(body).toContain('kilder_users 3');
    expect(body).toMatch(/kilder_db_size_bytes \d+/);
    expect(body).toMatch(/kilder_db_connections \d+/);
    expect(body).toMatch(/kilder_node_rss_bytes \d+/);

    process.env.METRICS_TOKEN = 'secret-metrics-token';
    const tokenRes = await GET(
      new Request(`${APP}/api/metrics`, {
        headers: { authorization: 'Bearer secret-metrics-token' },
      }),
    );
    expect(tokenRes.status).toBe(200);
    expect(await tokenRes.text()).toContain('kilder_users 3');
  });
});
