import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { formatDateTime } from '@/lib/datetime';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { SiteSettingsForm } from '@/components/admin/site-settings-form';
import { SourceHealthTable } from '@/components/admin/source-health-table';
import { RssSourceForm } from '@/components/admin/rss-source-form';
import { StatsCards } from '@/components/admin/stats-cards';
import { SystemPanel } from '@/components/admin/system-panel';
import { AdminNav } from '@/components/admin/admin-nav';
import { requireAdmin } from '@/server/auth/guard';
import { getAdminStats } from '@/server/admin/stats';
import { getRequestSettings } from '@/server/settings/service';
import { listRecentRuns, listSourcesWithHealth } from '@/server/sources/health';
import { collectAppFootprint, collectContainerSnapshot, collectDbStats, listResourceSamples } from '@/server/system/stats';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'admin' });
  return buildPageMetadata({ locale, path: '/admin', title: t('title'), description: t('lead'), private: true });
}


export const dynamic = 'force-dynamic';

export default async function AdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ runStatus?: string }>;
}) {
  const { locale } = await params;
  const { runStatus: rawRunStatus } = await searchParams;
  const runStatus = rawRunStatus === 'ok' || rawRunStatus === 'failed' ? rawRunStatus : undefined;
  setRequestLocale(locale);
  const admin = await requireAdmin();
  const t = await getTranslations('admin');
  const [stats, sourceRows, runs, settings, systemSnapshot, dbStats, resourceSamples] = await Promise.all([
    getAdminStats(),
    listSourcesWithHealth(),
    listRecentRuns(20, runStatus),
    getRequestSettings(),
    collectContainerSnapshot(),
    collectDbStats(),
    listResourceSamples(24),
  ]);
  const footprint = await collectAppFootprint(dbStats.sizeBytes);
  return (
    <section className="space-y-6">
      <header>
        <p className="k-eyebrow">{"// "}{t('eyebrow')}</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
        <div className="mt-3">
          <AdminNav />
        </div>
      </header>

      <StatsCards stats={stats} />

      <SystemPanel snapshot={systemSnapshot} dbStats={dbStats} samples={resourceSamples} footprint={footprint} />

      <RssSourceForm />
      <article className="k-card space-y-3">
        <header>
          <h2 className="font-mono text-base font-bold">{t('health.title')}</h2>
          <p className="mt-1 max-w-prose text-sm text-muted">{t('health.lead')}</p>
        </header>
        <SourceHealthTable sources={sourceRows} />
      </article>

      <article className="k-card space-y-3">
        <header className="space-y-2">
          <h2 className="font-mono text-base font-bold">{t('runs.title')}</h2>
          <p className="max-w-prose text-sm text-muted">{t('runs.lead')}</p>
          <nav className="flex flex-wrap gap-2" aria-label={t('runs.filterAria')}>
            {[
              { key: 'all', label: t('runs.filterAll'), value: undefined },
              { key: 'ok', label: t('runs.filterOk'), value: 'ok' as const },
              { key: 'failed', label: t('runs.filterFailed'), value: 'failed' as const },
            ].map((item) => {
              const active = runStatus === item.value;
              return (
                <Link
                  key={item.key}
                  href={{ pathname: '/admin', query: item.value ? { runStatus: item.value } : {} }}
                  scroll={false}
                  className={
                    active
                      ? 'rounded-full border border-accent px-3 py-1 font-mono text-xs text-accent'
                      : 'rounded-full border border-border px-3 py-1 font-mono text-xs text-muted hover:text-text'
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </header>
        {runs.length === 0 ? (
          <p className="text-sm text-muted">{t('runs.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="font-mono text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">{t('runs.source')}</th>
                  <th className="py-2 pr-3">{t('runs.status')}</th>
                  <th className="py-2 pr-3">{t('runs.started')}</th>
                  <th className="py-2 pr-3 text-right">{t('runs.items')}</th>
                  <th className="py-2 pr-3 text-right">{t('runs.new')}</th>
                  <th className="py-2 pr-3 text-right">{t('runs.duration')}</th>
                  <th className="py-2">{t('runs.error')}</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id} className="border-t border-border align-top">
                    <td className="py-2 pr-3 font-mono">{run.sourceName}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-xs ${
                          run.status === 'ok' ? 'border-success text-success' : 'border-danger text-danger'
                        }`}
                      >
                        {run.status === 'ok' ? t('runs.ok') : t('runs.failed')}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-xs text-muted">
                      <time dateTime={run.startedAt.toISOString()}>{formatDateTime(run.startedAt)}</time>
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{run.itemCount}</td>
                    <td className="py-2 pr-3 text-right font-mono">{run.newCount}</td>
                    <td className="py-2 pr-3 text-right font-mono text-xs text-muted">
                      {run.durationMs !== null ? `${run.durationMs} ms` : '-'}
                    </td>
                    <td className="max-w-xs py-2 text-xs text-danger break-words">{run.error ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>


      <article className="k-card space-y-3">
        <header>
          <h2 className="font-mono text-base font-bold">{t('settings.title')}</h2>
          <p className="mt-1 max-w-prose text-sm text-muted">{t('settings.lead')}</p>
        </header>
        <SiteSettingsForm
          settings={{ ...settings, resendApiKey: '' }}
          hasResendKey={Boolean(settings.resendApiKey || process.env.RESEND_API_KEY)}
          testEmail={admin.email}
        />
      </article>
    </section>
  );
}
