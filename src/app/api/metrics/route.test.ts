import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { GET } from './route';

describe('GET /api/metrics', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('serves Prometheus metrics with stats and runtime values', async () => {
    await db.insert(user).values({ id: 'u1', name: 'U', email: 'metrics@example.test' });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    const body = await res.text();
    expect(body).toMatch(/kilder_info\{version="[^"]+"\} 1/);
    expect(body).toContain('kilder_users 1');
    expect(body).toMatch(/kilder_db_size_bytes \d+/);
    expect(body).toMatch(/kilder_db_connections \d+/);
    expect(body).toMatch(/kilder_node_rss_bytes \d+/);
    expect(body).toContain('kilder_scrape_runs_24h{status="ok"} 0');
    expect(body).toContain('kilder_scrape_runs_24h{status="failed"} 0');
  });
});
