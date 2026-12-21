import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { Link } from '@/i18n/navigation';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.forgot' });
  return buildPageMetadata({ locale, path: '/forgot-password', title: t('title'), description: t('lead'), private: true });
}


export default async function ForgotPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth.forgot');

  return (
    <section className="mx-auto max-w-sm py-8">
      <p className="k-eyebrow">{"// "}{t('title')}</p>
      <h1 className="mt-1 font-mono text-2xl font-bold">{t('title')}</h1>
      <p className="mt-2 mb-6 text-sm text-muted">{t('lead')}</p>
      <ForgotPasswordForm />
      <Link href="/login" className="mt-6 inline-block text-sm text-accent underline-offset-4 hover:underline">
        {t('backToLogin')}
      </Link>
    </section>
  );
}
