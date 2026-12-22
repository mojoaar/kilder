import { getTranslations } from 'next-intl/server';
import { formatDateTime } from '@/lib/datetime';
import type { AppFootprint, ContainerSnapshot, DbStats, ResourceSampleRow } from '@/server/system/stats';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m`;
}

function Sparkline({ values, label, current }: { values: number[]; label: string; current: string }) {
  const max = Math.max(1, ...values);
  const points =
    values.length > 1
      ? values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - (v / max) * 28}`).join(' ')
      : '0,30 100,30';
  return (
    <div className="rounded border border-border p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-xs text-muted">{label}</span>
        <span className="font-mono text-xs font-bold">{current}</span>
      </div>
      <svg viewBox="0 0 100 30" className="mt-2 h-12 w-full text-accent" preserveAspectRatio="none" aria-hidden="true">
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
          points={points}
        />
      </svg>
    </div>
  );
}

export async function SystemPanel({
  snapshot,
  dbStats,
  samples,
  footprint,
}: {
  snapshot: ContainerSnapshot;
  dbStats: DbStats;
  samples: ResourceSampleRow[];
  footprint: AppFootprint;
}) {
  const t = await getTranslations('admin.system');
  const memPct = snapshot.memLimit ? (snapshot.memUsed / snapshot.memLimit) * 100 : null;
  const diskPct = snapshot.diskTotal ? (snapshot.diskUsed / snapshot.diskTotal) * 100 : 0;
  const cpuValues = samples.map((s) => s.cpuPercent ?? 0);
  const memValues = samples.map((s) =>
    s.memLimit > 0 ? (s.memUsed / s.memLimit) * 100 : s.memUsed / (1024 * 1024),
  );
  const diskValues = samples.map((s) => (s.diskTotal > 0 ? (s.diskUsed / s.diskTotal) * 100 : 0));
  const cards = [
    {
      key: 'cpu',
      label: snapshot.cpuSource === 'process' ? t('cpuProcess') : t('cpu'),
      value: snapshot.cpuPercent !== null ? `${snapshot.cpuPercent.toFixed(1)}%` : t('unavailable'),
    },
    {
      key: 'memory',
      label: t('memory'),
      value: memPct !== null ? `${memPct.toFixed(1)}% (${formatBytes(snapshot.memUsed)} / ${formatBytes(snapshot.memLimit ?? 0)})` : formatBytes(snapshot.memUsed),
    },
    {
      key: 'disk',
      label: t('disk'),
      value: `${diskPct.toFixed(1)}% (${formatBytes(snapshot.diskUsed)} / ${formatBytes(snapshot.diskTotal)})`,
    },
    {
      key: 'heap',
      label: t('heap'),
      value: `${formatBytes(snapshot.heapUsed)} / ${formatBytes(snapshot.heapTotal)}`,
    },
    { key: 'rss', label: t('rss'), value: formatBytes(snapshot.rss) },
    { key: 'uptime', label: t('uptime'), value: formatUptime(snapshot.uptimeSeconds) },
    { key: 'node', label: t('node'), value: `${snapshot.nodeVersion} · ${t('load')} ${snapshot.loadAvg.map((v) => v.toFixed(2)).join(' / ')}` },
  ];

  return (
    <article className="k-card space-y-4">
      <header>
        <h2 className="font-mono text-base font-bold">{t('title')}</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{t('lead')}</p>
        <p className="mt-1 font-mono text-xs text-muted">
          {t('sampledAt')}: {formatDateTime(snapshot.sampledAt)} ·{' '}
          {snapshot.available ? t('containerAvailable') : t('containerUnavailable')}
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <div key={card.key} className="rounded border border-border p-3">
            <p className="font-mono text-xs uppercase tracking-wide text-muted">{card.label}</p>
            <p className="mt-1 font-mono text-sm font-bold break-words">{card.value}</p>
          </div>
        ))}
      </div>

      <section className="space-y-2">
        <h3 className="font-mono text-sm font-bold">{t('footprintTitle')}</h3>
        <p className="font-mono text-xs text-muted">
          {t('footprintTotal')}: {formatBytes(footprint.totalBytes)} · {t('footprintNote')}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { key: 'app', label: t('footprintApp'), value: formatBytes(footprint.appBytes) },
            { key: 'media', label: t('footprintMedia'), value: formatBytes(footprint.mediaBytes) },
            { key: 'mail', label: t('footprintMail'), value: formatBytes(footprint.mailBytes) },
            { key: 'db', label: t('footprintDb'), value: formatBytes(footprint.dbBytes) },
          ].map((item) => (
            <div key={item.key} className="rounded border border-border p-3">
              <p className="font-mono text-xs uppercase tracking-wide text-muted">{item.label}</p>
              <p className="mt-1 font-mono text-sm font-bold">{item.value}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="font-mono text-sm font-bold">{t('trends')}</h3>
        {samples.length > 1 ? (
          <div className="grid gap-3 md:grid-cols-3">
            <Sparkline
              label={t('cpuTrend')}
              current={`${(cpuValues[cpuValues.length - 1] ?? 0).toFixed(1)}%`}
              values={cpuValues}
            />
            <Sparkline
              label={memPct !== null ? t('memoryTrend') : t('memoryTrendMb')}
              current={memPct !== null ? `${(memValues[memValues.length - 1] ?? 0).toFixed(1)}%` : formatBytes(snapshot.memUsed)}
              values={memValues}
            />
            <Sparkline
              label={t('diskTrend')}
              current={`${(diskValues[diskValues.length - 1] ?? 0).toFixed(1)}%`}
              values={diskValues}
            />
          </div>
        ) : (
          <p className="text-xs text-muted">{t('noSamples')}</p>
        )}
        <p className="font-mono text-xs text-muted">{t('samples', { count: samples.length })}</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-mono text-sm font-bold">{t('dbTitle')}</h3>
        <p className="font-mono text-xs text-muted">
          {t('dbSize')}: {formatBytes(dbStats.sizeBytes)} · {t('connections')}: {dbStats.connections} /{' '}
          {dbStats.maxConnections} · PostgreSQL {dbStats.version}
        </p>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="font-mono text-xs uppercase text-muted">
              <tr>
                <th className="py-1 pr-3">{t('table')}</th>
                <th className="py-1 pr-3 text-right">{t('rows')}</th>
                <th className="py-1 text-right">{t('size')}</th>
              </tr>
            </thead>
            <tbody>
              {dbStats.tables.map((table) => (
                <tr key={table.name} className="border-t border-border">
                  <td className="py-1 pr-3 font-mono text-xs">{table.name}</td>
                  <td className="py-1 pr-3 text-right font-mono text-xs">{table.rowEstimate}</td>
                  <td className="py-1 text-right font-mono text-xs">{formatBytes(table.sizeBytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </article>
  );
}
