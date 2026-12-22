'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { DEFAULT_LOCALE, LOCALE_LABELS, LOCALES, type Locale } from '@/i18n/routing';

export function LocaleSwitcher() {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const t = useTranslations('common');
  const index = LOCALES.indexOf(locale);
  const next: Locale = LOCALES[(index === -1 ? 0 : index + 1) % LOCALES.length] ?? DEFAULT_LOCALE;
  return (
    <Link
      href={pathname}
      locale={next}
      className="k-btn k-btn-ghost !px-2 font-mono text-xs"
      aria-label={t('language')}
      title={LOCALE_LABELS[next]}
    >
      {next.toUpperCase()}
    </Link>
  );
}
