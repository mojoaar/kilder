'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { LOCALE_LABELS, type Locale } from '@/i18n/routing';

export function LocaleSwitcher() {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const t = useTranslations('common');
  const other: Locale = locale === 'en' ? 'da' : 'en';
  return (
    <Link
      href={pathname}
      locale={other}
      className="k-btn k-btn-ghost !px-2 font-mono text-xs"
      aria-label={t('language')}
      title={LOCALE_LABELS[other]}
    >
      {other.toUpperCase()}
    </Link>
  );
}
