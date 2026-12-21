import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SourceList } from '@/components/sources/source-list';
import { requireUser } from '@/server/auth/guard';
import { getSettings } from '@/server/settings/service';
import { listSources } from '@/server/sources/service';
import { listSubscriptions } from '@/server/subscriptions/service';

export default async function SourcesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireUser();
  const t = await getTranslations('sources');
  const [sources, subscriptions, settings] = await Promise.all([
    listSources(),
    listSubscriptions(user.id),
    getSettings(),
  ]);

  return (
    <section>
      <p className="k-eyebrow">{"// "}{t('title')}</p>
      <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
      <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
      <div className="mt-6">
        <SourceList
          sources={sources}
          subscriptions={subscriptions}
          intervalMinutes={settings.scrapeIntervalMinutes}
        />
      </div>
    </section>
  );
}
