'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createRssSourceAction } from '@/app/[locale]/admin/actions';

export function RssSourceForm() {
  const t = useTranslations('admin.sources');
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setStatus('idle');
    const form = event.currentTarget;
    const result = await createRssSourceAction(new FormData(form));
    setBusy(false);
    if ('error' in result) {
      setStatus('error');
      return;
    }
    setStatus('saved');
    form.reset();
    router.refresh();
  }

  return (
    <details className="k-card">
      <summary className="cursor-pointer font-mono text-sm font-bold">{t('addTitle')}</summary>
      <form onSubmit={onSubmit} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-muted">{t('name')}</span>
          <input name="name" required maxLength={60} className="k-input mt-1 w-full" />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('feedUrl')}</span>
          <input name="url" type="url" required placeholder="https://example.com/rss" className="k-input mt-1 w-full" />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('homeUrl')}</span>
          <input name="homeUrl" type="url" placeholder="https://example.com" className="k-input mt-1 w-full" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-sm">
            <span className="text-muted">{t('retentionDays')}</span>
            <input name="retentionDays" type="number" min={1} max={365} className="k-input mt-1 w-full" />
          </label>
          <label className="block text-sm">
            <span className="text-muted">{t('retentionMaxItems')}</span>
            <input name="retentionMaxItems" type="number" min={1} max={1000} className="k-input mt-1 w-full" />
          </label>
        </div>
        <div className="flex items-center gap-3 sm:col-span-2">
          <button type="submit" className="k-btn px-3 py-1.5 text-sm" disabled={busy}>
            {t('addSubmit')}
          </button>
          {status === 'saved' ? <span className="text-xs text-success">{t('added')}</span> : null}
          {status === 'error' ? <span className="text-xs text-danger">{t('addError')}</span> : null}
        </div>
      </form>
    </details>
  );
}
