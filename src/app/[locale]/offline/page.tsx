import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OfflinePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('pwa');

  return (
    <section className="mx-auto max-w-md space-y-4 py-12 text-center">
      <p className="k-eyebrow">{"// "}{t('offlineEyebrow')}</p>
      <h1 className="font-mono text-2xl font-bold">{t('offlineTitle')}</h1>
      <p className="text-sm text-muted">{t('offlineBody')}</p>
      <Link href="/" className="k-btn inline-block px-4 py-2 text-sm">
        {t('offlineHome')}
      </Link>
    </section>
  );
}
