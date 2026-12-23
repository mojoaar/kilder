'use client';

import { useTranslations } from 'next-intl';

export function ItemStateButtons({
  saved,
  read,
  pending,
  onToggle,
}: {
  saved: boolean;
  read: boolean;
  pending: boolean;
  onToggle: (patch: { saved?: boolean; read?: boolean }) => void;
}) {
  const t = useTranslations('overview');

  return (
    <span className="ml-auto flex items-center gap-2 font-mono text-xs">
      <button
        type="button"
        disabled={pending}
        aria-pressed={saved}
        onClick={() => onToggle({ saved: !saved })}
        className={saved ? 'text-accent hover:underline' : 'text-muted hover:text-fg'}
      >
        {saved ? t('savedItem') : t('saveItem')}
      </button>
      <span aria-hidden="true" className="text-muted">
        ·
      </span>
      <button
        type="button"
        disabled={pending}
        aria-pressed={read}
        onClick={() => onToggle({ read: !read })}
        className={read ? 'text-accent hover:underline' : 'text-muted hover:text-fg'}
      >
        {read ? t('markUnread') : t('markRead')}
      </button>
    </span>
  );
}
