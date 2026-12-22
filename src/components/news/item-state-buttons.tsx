'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { toggleItemStateAction } from '@/app/[locale]/item-actions';

export function ItemStateButtons({
  itemId,
  initialSaved,
  initialRead,
}: {
  itemId: string;
  initialSaved: boolean;
  initialRead: boolean;
}) {
  const t = useTranslations('overview');
  const [saved, setSaved] = useState(initialSaved);
  const [read, setRead] = useState(initialRead);
  const [pending, startTransition] = useTransition();

  function handleToggle(patch: { saved?: boolean; read?: boolean }) {
    const nextSaved = patch.saved ?? saved;
    const nextRead = patch.read ?? read;
    setSaved(nextSaved);
    setRead(nextRead);
    startTransition(async () => {
      const res = await toggleItemStateAction({ itemId, ...patch });
      if ('error' in res) {
        setSaved(saved);
        setRead(read);
      } else {
        setSaved(res.saved);
        setRead(res.read);
      }
    });
  }

  return (
    <span className="ml-auto flex items-center gap-2 font-mono text-xs">
      <button
        type="button"
        disabled={pending}
        aria-pressed={saved}
        onClick={() => handleToggle({ saved: !saved })}
        className={saved ? 'text-accent hover:underline' : 'text-muted hover:text-fg'}
      >
        {saved ? t('savedBadge') : t('saveItem')}
      </button>
      <span aria-hidden="true" className="text-muted">
        ·
      </span>
      <button
        type="button"
        disabled={pending}
        aria-pressed={read}
        onClick={() => handleToggle({ read: !read })}
        className={read ? 'text-accent hover:underline' : 'text-muted hover:text-fg'}
      >
        {read ? t('markUnread') : t('markRead')}
      </button>
    </span>
  );
}
