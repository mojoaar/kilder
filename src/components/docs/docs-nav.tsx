'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';

const ITEMS = [
  { href: '/docs', key: 'overview' },
  { href: '/docs/api', key: 'api' },
  { href: '/docs/mcp', key: 'mcp' },
  { href: '/docs/feeds', key: 'feeds' },
  { href: '/docs/self-hosting', key: 'selfHosting' },
  { href: '/docs/adapters', key: 'adapters' },
] as const;

export function DocsNav() {
  const t = useTranslations('docs.nav');
  const pathname = usePathname();
  return (
    <nav aria-label={t('overview')} className="flex flex-wrap gap-2">
      {ITEMS.map((item) => {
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
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}
