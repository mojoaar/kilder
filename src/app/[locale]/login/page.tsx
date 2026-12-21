import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { Link } from '@/i18n/navigation';
import { LoginForm } from '@/components/auth/login-form';
import { ResendVerificationForm } from '@/components/auth/resend-verification-form';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.login' });
  return buildPageMetadata({ locale, path: '/login', title: t('title'), description: t('lead'), private: true });
}


export default async function LoginPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth.login');
  const ts = await getTranslations('auth.signup');

  return (
    <section className="mx-auto max-w-sm py-8">
      <p className="k-eyebrow">{"// "}{t('title')}</p>
      <h1 className="mt-1 font-mono text-2xl font-bold">{t('title')}</h1>
      <p className="mt-2 mb-6 text-sm text-muted">{t('lead')}</p>
      <LoginForm />
      <ResendVerificationForm callbackURL={`${process.env.APP_URL ?? ''}${locale === 'en' ? '' : `/${locale}`}/verify-email?verified=1`} />
      <div className="mt-6 flex flex-col gap-1 text-sm text-muted">
        <Link href="/forgot-password" className="text-accent underline-offset-4 hover:underline">
          {t('forgot')}
        </Link>
        <span>
          {t('noAccount')}{' '}
          <Link href="/signup" className="text-accent underline-offset-4 hover:underline">
            {ts('submit')}
          </Link>
        </span>
      </div>
    </section>
  );
}
