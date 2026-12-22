import { createHash, timingSafeEqual } from 'node:crypto';
import { APP_VERSION } from '@/lib/version';
import { getAdminStats } from '@/server/admin/stats';
import { getSessionForHeaders } from '@/server/auth/session';
import { collectContainerSnapshot, collectDbStats } from '@/server/system/stats';

export const dynamic = 'force-dynamic';

function metric(name: string, value: number | null, labels = ''): string {
  return value === null ? '' : `kilder_${name}${labels} ${value}`;
}

function validMetricsBearer(header: string | null, expected: string | undefined): boolean {
  if (!header || !expected || expected.length < 16) return false;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return false;
  const providedHash = createHash('sha256').update(match[1]!).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

export async function GET(request: Request) {
  const configuredToken = process.env.METRICS_TOKEN?.trim();
  const authHeader = request.headers.get('authorization');
  if (!validMetricsBearer(authHeader, configuredToken)) {
    if (authHeader) {
      return Response.json({ error: { code: 'unauthorized', message: 'Invalid metrics token' } }, { status: 401 });
    }
    const session = await getSessionForHeaders(request.headers);
    if (!session) {
      return Response.json({ error: { code: 'unauthorized', message: 'Authentication required' } }, { status: 401 });
    }
    if ((session.user as { role?: string | null }).role !== 'admin') {
      return Response.json({ error: { code: 'forbidden', message: 'Admin access required' } }, { status: 403 });
    }
  }

  const [stats, snapshot, dbStats] = await Promise.all([
    getAdminStats(),
    collectContainerSnapshot(),
    collectDbStats(),
  ]);
  const lines = [
    '# HELP kilder_info Build information.',
    '# TYPE kilder_info gauge',
    `kilder_info{version="${APP_VERSION}"} 1`,
    '# HELP kilder_up Whether the app is serving requests.',
    '# TYPE kilder_up gauge',
    'kilder_up 1',
    metric('users', stats.users),
    metric('admins', stats.admins),
    metric('sources', stats.sources),
    metric('sources_enabled', stats.enabledSources),
    metric('items', stats.items),
    metric('items_24h', stats.itemsLast24h),
    metric('scrape_runs_24h', stats.runsLast24h.ok, '{status="ok"}'),
    metric('scrape_runs_24h', stats.runsLast24h.failed, '{status="failed"}'),
    metric('cpu_percent', snapshot.cpuPercent),
    metric('memory_bytes', snapshot.memUsed),
    metric('memory_limit_bytes', snapshot.memLimit),
    metric('disk_used_bytes', snapshot.diskUsed),
    metric('disk_total_bytes', snapshot.diskTotal),
    metric('node_heap_used_bytes', snapshot.heapUsed),
    metric('node_rss_bytes', snapshot.rss),
    metric('process_uptime_seconds', snapshot.uptimeSeconds),
    metric('db_size_bytes', dbStats.sizeBytes),
    metric('db_connections', dbStats.connections),
    metric('db_connections_max', dbStats.maxConnections),
  ].filter(Boolean);
  return new Response(`${lines.join('\n')}\n`, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
