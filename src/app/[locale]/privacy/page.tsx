import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'privacy' });
  return buildPageMetadata({ locale, path: '/privacy', title: t('title'), description: t('lead') });
}

const SECTIONS = [
  'summary',
  'account',
  'technical',
  'android',
  'services',
  'cookies',
  'retention',
  'security',
  'children',
  'changes',
  'contact',
] as const;

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('privacy');

  return (
    <article className="w-full space-y-6">
      <header className="w-full">
        <p className="k-eyebrow">{"// "}privacy</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 w-full text-sm text-muted">{t('lead')}</p>
        <p className="mt-2 font-mono text-xs text-muted">{t('effective')}</p>
      </header>

      {SECTIONS.map((key) => (
        <section key={key} className="w-full space-y-2">
          <h2 className="font-mono text-base font-bold">{t(`${key}Title`)}</h2>
          <p className="w-full text-sm leading-relaxed text-muted">{t(`${key}Body`)}</p>
        </section>
      ))}
    </article>
  );
}
