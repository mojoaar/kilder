'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';

const ITEMS = [
  { href: '/docs', key: 'overview' },
  { href: '/docs/api', key: 'api' },
  { href: '/docs/mcp', key: 'mcp' },
  { href: '/docs/feeds', key: 'feeds' },
  { href: '/docs/android', key: 'android' },
  { href: '/docs/self-hosting', key: 'selfHosting' },
  { href: '/docs/adapters', key: 'adapters' },
] as const;

export function DocsNav() {
  const t = useTranslations('docs.nav');
  const pathname = usePathname();
  return (
    <nav aria-label={t('overview')} className="flex flex-wrap gap-2 md:flex-col md:items-stretch md:gap-1">
      <p className="hidden px-2 font-mono text-xs tracking-wide text-muted uppercase md:block">{"// "}docs</p>
      {ITEMS.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={
              active
                ? 'rounded-full border border-accent px-3 py-1 font-mono text-xs text-accent md:rounded-none md:border-0 md:border-l-2 md:border-accent md:px-2 md:py-1.5 md:text-sm'
                : 'rounded-full border border-border px-3 py-1 font-mono text-xs text-muted hover:text-text md:rounded-none md:border-0 md:border-l-2 md:border-transparent md:px-2 md:py-1.5 md:text-sm'
            }
          >
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}
