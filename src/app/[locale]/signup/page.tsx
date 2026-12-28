import { headers } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import { Link } from '@/i18n/navigation';
import { getRequestSettings } from '@/server/settings/service';
import { SignupForm } from '@/components/auth/signup-form';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.signup' });
  return buildPageMetadata({ locale, path: '/signup', title: t('title'), description: t('lead'), private: true });
}


export default async function SignupPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth.signup');
  const ta = await getTranslations('auth.login');
  const settings = await getRequestSettings();
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <section className="mx-auto max-w-sm py-8">
      <p className="k-eyebrow">{"// "}{t('title')}</p>
      <h1 className="mt-1 font-mono text-2xl font-bold">{t('title')}</h1>
      <p className="mt-2 mb-6 text-sm text-muted">{t('lead')}</p>
      {settings.registrationOpen ? (
        <SignupForm
          turnstileSiteKey={settings.turnstileEnabled ? settings.turnstileSiteKey : undefined}
          nonce={nonce}
        />
      ) : (
        <p className="k-card p-4 text-sm text-danger" role="status">
          {t('closed')}
        </p>
      )}
      <p className="mt-6 text-sm text-muted">
        {t('haveAccount')}{' '}
        <Link href="/login" className="text-accent underline-offset-4 hover:underline">
          {ta('submit')}
        </Link>
      </p>
    </section>
  );
}
