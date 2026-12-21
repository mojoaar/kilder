import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { Link } from '@/i18n/navigation';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.reset' });
  return buildPageMetadata({ locale, path: '/reset-password', title: t('title'), description: t('lead'), private: true });
}


export default async function ResetPasswordPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const t = await getTranslations('auth.reset');
  const token = typeof query.token === 'string' ? query.token : '';

  return (
    <section className="mx-auto max-w-sm py-8">
      <p className="k-eyebrow">{"// "}{t('title')}</p>
      <h1 className="mt-1 font-mono text-2xl font-bold">{t('title')}</h1>
      <p className="mt-2 mb-6 text-sm text-muted">{t('lead')}</p>
      {token ? (
        <ResetPasswordForm token={token} />
      ) : (
        <p className="k-card p-4 text-sm text-danger" role="alert">
          {t('invalid')}
        </p>
      )}
      <Link href="/login" className="mt-6 inline-block text-sm text-accent underline-offset-4 hover:underline">
        {t('goToLogin')}
      </Link>
    </section>
  );
}
