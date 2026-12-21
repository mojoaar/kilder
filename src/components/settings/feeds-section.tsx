'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { regenerateFeedAction } from '@/app/[locale]/settings/actions';

function CopyField({ label, value }: { label: string; value: string }) {
  const t = useTranslations('settings.feeds');
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // clipboard may be unavailable; the URL stays selectable
    }
  }

  return (
    <label className="block space-y-1 text-sm">
      <span className="text-muted">{label}</span>
      <span className="flex flex-wrap items-center gap-2">
        <input className="k-input min-w-0 flex-1 font-mono text-xs" readOnly value={value} onFocus={(event) => event.target.select()} />
        <button type="button" className="k-btn-ghost px-3 py-1.5 text-xs" onClick={copy}>
          {copied ? t('copied') : t('copy')}
        </button>
      </span>
    </label>
  );
}

export function FeedsSection({ rss, atom }: { rss: string; atom: string }) {
  const t = useTranslations('settings.feeds');

  return (
    <div className="space-y-4">
      <CopyField label={t('rss')} value={rss} />
      <CopyField label={t('atom')} value={atom} />
      <form action={regenerateFeedAction} className="space-y-2">
        <button type="submit" className="k-btn-ghost px-3 py-1.5 text-xs">
          {t('regenerate')}
        </button>
        <p className="text-xs text-warning">{t('regenerateWarning')}</p>
      </form>
    </div>
  );
}
