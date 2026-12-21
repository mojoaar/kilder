import { getTranslations } from 'next-intl/server';
import type { AdminStats } from '@/server/admin/stats';

export async function StatsCards({ stats }: { stats: AdminStats }) {
  const t = await getTranslations('admin.stats');
  const cards = [
    { key: 'users', label: t('users'), value: stats.users, hint: t('admins', { count: stats.admins }) },
    { key: 'sources', label: t('sources'), value: stats.sources, hint: t('enabled', { count: stats.enabledSources }) },
    { key: 'items', label: t('items'), value: stats.items, hint: t('items24h', { count: stats.itemsLast24h }) },
    {
      key: 'runs',
      label: t('runs24h'),
      value: stats.runsLast24h.ok + stats.runsLast24h.failed,
      hint: t('runsBreakdown', { ok: stats.runsLast24h.ok, failed: stats.runsLast24h.failed }),
    },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <div key={card.key} className="k-card">
          <p className="font-mono text-xs uppercase tracking-wide text-muted">{card.label}</p>
          <p className="mt-1 font-mono text-2xl font-bold">{card.value}</p>
          <p className="mt-1 text-xs text-muted">{card.hint}</p>
        </div>
      ))}
    </div>
  );
}
