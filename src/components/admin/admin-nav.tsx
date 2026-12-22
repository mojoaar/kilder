'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';

export function AdminNav() {
  const t = useTranslations('admin');
  const pathname = usePathname();
  const items = [
    { href: '/admin', label: t('navOverview') },
    { href: '/admin/sources', label: t('navSources') },
    { href: '/admin/users', label: t('navUsers') },
    { href: '/admin/suggestions', label: t('navSuggestions') },
  ];
  return (
    <nav aria-label={t('title')} className="flex flex-wrap gap-2">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={
              active
                ? 'rounded-full border border-accent px-3 py-1 font-mono text-xs text-accent'
                : 'rounded-full border border-border px-3 py-1 font-mono text-xs text-muted hover:text-text'
            }
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
