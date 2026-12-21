import { getTranslations, setRequestLocale } from 'next-intl/server';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');
  return (
    <section>
      <p className="k-eyebrow">{"// "}{t('title')}</p>
      <h1 className="mt-2 font-mono text-3xl font-bold">{t('lead')}</h1>
    </section>
  );
}
