import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AdminAutoRefresh } from '@/components/admin/admin-auto-refresh';
import { AdminNav } from '@/components/admin/admin-nav';
import { SiteSettingsForm } from '@/components/admin/site-settings-form';
import { StatsCards } from '@/components/admin/stats-cards';
import { SystemPanel } from '@/components/admin/system-panel';
import { buildPageMetadata } from '@/lib/seo';
import { getAdminStats } from '@/server/admin/stats';
import { requireAdmin } from '@/server/auth/guard';
import { getRequestSettings } from '@/server/settings/service';
import { collectAppFootprint, collectContainerSnapshot, collectDbStats, listResourceSamples } from '@/server/system/stats';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'admin' });
  return buildPageMetadata({ locale, path: '/admin', title: t('title'), description: t('lead'), private: true });
}

export const dynamic = 'force-dynamic';

export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const admin = await requireAdmin();
  const t = await getTranslations('admin');
  const [stats, settings, systemSnapshot, dbStats, resourceSamples] = await Promise.all([
    getAdminStats(),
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
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <AdminNav />
          <AdminAutoRefresh />
        </div>
      </header>

      <StatsCards stats={stats} />

      <SystemPanel snapshot={systemSnapshot} dbStats={dbStats} samples={resourceSamples} footprint={footprint} />

      <article className="k-card space-y-3">
        <header>
          <h2 className="font-mono text-base font-bold">{t('settings.title')}</h2>
          <p className="mt-1 max-w-prose text-sm text-muted">{t('settings.lead')}</p>
        </header>
        <SiteSettingsForm
          settings={{ ...settings, resendApiKey: '', turnstileSecretKey: '' }}
          hasResendKey={Boolean(settings.resendApiKey || process.env.RESEND_API_KEY)}
          hasTurnstileSecret={Boolean(settings.turnstileSecretKey)}
          testEmail={admin.email}
        />
      </article>
    </section>
  );
}
