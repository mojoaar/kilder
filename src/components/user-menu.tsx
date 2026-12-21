'use client';

import { useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { UserAvatar } from '@/components/user-avatar';

export function UserMenu({ name, image }: { name: string; image: string | null }) {
  const t = useTranslations('nav');
  const detailsRef = useRef<HTMLDetailsElement>(null);

  return (
    <details ref={detailsRef} className="relative">
      <summary
        className="k-btn-ghost flex cursor-pointer list-none items-center gap-2 px-2 py-1 text-sm"
        aria-label={t('account')}
      >
        <UserAvatar name={name} image={image} />
        <span className="max-w-32 truncate">{name}</span>
        <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden />
      </summary>
      <div
        className="k-card absolute right-0 z-50 mt-2 flex w-48 flex-col items-stretch gap-1 text-sm"
        style={{ padding: '0.5rem' }}
      >
        <Link
          href="/settings"
          onClick={() => detailsRef.current?.removeAttribute('open')}
          className="rounded px-2 py-1 text-muted hover:text-text"
        >
          {t('settings')}
        </Link>
        <SignOutButton />
      </div>
    </details>
  );
}
