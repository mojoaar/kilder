import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { Link } from '@/i18n/navigation';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.verify' });
  return buildPageMetadata({ locale, path: '/verify-email', title: t('title'), description: t('verifiedLead'), private: true });
}


export default async function VerifyEmailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const t = await getTranslations('auth.verify');
  const ts = await getTranslations('auth.signup');
  const failed = typeof query.error === 'string';
  const verified = typeof query.verified === 'string';

  return (
    <section className="mx-auto max-w-md py-8">
      <p className="k-eyebrow">{"// "}{t('title')}</p>
      {failed ? (
        <>
          <h1 className="mt-1 font-mono text-2xl font-bold text-danger">{t('failed')}</h1>
          <p className="mt-2 text-sm text-muted">{t('failedLead')}</p>
        </>
      ) : verified ? (
        <>
          <h1 className="mt-1 font-mono text-2xl font-bold text-success">{t('verified')}</h1>
          <p className="mt-2 text-sm text-muted">{t('verifiedLead')}</p>
        </>
      ) : (
        <>
          <h1 className="mt-1 font-mono text-2xl font-bold">{ts('successTitle')}</h1>
          <p className="mt-2 text-sm text-muted">{ts('successLead')}</p>
        </>
      )}
      <Link href="/login" className="k-btn mt-6">
        {t('goToLogin')}
      </Link>
    </section>
  );
}
