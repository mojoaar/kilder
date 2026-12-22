'use client';

import { useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { markPageReadAction } from '@/app/[locale]/item-actions';

export function MarkPageReadButton({ itemIds }: { itemIds: string[] }) {
  const t = useTranslations('overview');
  const [pending, startTransition] = useTransition();
  if (itemIds.length === 0) return null;

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          await markPageReadAction(itemIds);
        });
      }}
      className="k-btn-ghost py-1 text-xs"
    >
      {t('markPageRead')}
    </button>
  );
}
