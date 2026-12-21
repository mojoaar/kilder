import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Overview } from '@/components/news/overview';
import { getCurrentUser } from '@/server/auth/session';
import { listItems } from '@/server/items/service';
import { listSubscriptions } from '@/server/subscriptions/service';
import { feedUrls, getFeedToken } from '@/server/feeds/tokens';

export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUser();
  if (!user) return {};
  const urls = feedUrls(await getFeedToken(user.id));
  return {
    alternates: {
      types: { 'application/rss+xml': urls.rss, 'application/atom+xml': urls.atom },
    },
  };
}

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ source?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();

  if (!user) {
    const t = await getTranslations('home');
    return (
      <section>
        <p className="k-eyebrow">{"// "}{t('title')}</p>
        <h1 className="mt-2 font-mono text-3xl font-bold">{t('lead')}</h1>
      </section>
    );
  }

  const { source } = await searchParams;
  const subscriptions = await listSubscriptions(user.id);
  const activeSource =
    source && subscriptions.some((sub) => sub.sourceKey === source) ? source : undefined;
  const items =
    subscriptions.length > 0
      ? (await listItems({ userId: user.id, sourceKey: activeSource })).data
      : [];
  const t = await getTranslations('overview');

  return (
    <section>
      <p className="k-eyebrow">{"// "}{t('eyebrow')}</p>
      <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
      <div className="mt-6">
        <Overview items={items} subscriptions={subscriptions} activeSource={activeSource} />
      </div>
    </section>
  );
}
