'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

const INTERVAL_MS = 15_000;

function isEditingForm(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function AdminAutoRefresh() {
  const router = useRouter();
  const t = useTranslations('admin.autoRefresh');
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => {
      if (document.hidden || isEditingForm()) return;
      router.refresh();
    }, INTERVAL_MS);
    return () => clearInterval(id);
  }, [enabled, router]);

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-pressed={enabled}
        onClick={() => setEnabled((v) => !v)}
        className={
          enabled
            ? 'rounded-full border border-accent px-3 py-1 font-mono text-xs text-accent'
            : 'rounded-full border border-border px-3 py-1 font-mono text-xs text-muted hover:text-text'
        }
      >
        {enabled ? t('on') : t('paused')}
      </button>
      <button
        type="button"
        onClick={() => router.refresh()}
        className="rounded-full border border-border px-3 py-1 font-mono text-xs text-muted hover:text-text"
      >
        {t('refresh')}
      </button>
    </div>
  );
}
