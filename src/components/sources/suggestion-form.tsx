'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { suggestSourceAction } from '@/app/[locale]/sources/actions';

export function SuggestionForm() {
  const t = useTranslations('sources');
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'ok' | 'duplicate' | 'invalid_input' | 'error'>('idle');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setStatus('idle');
    setBusy(true);
    try {
      const result = await suggestSourceAction(new FormData(form));
      if ('error' in result) {
        setStatus(result.error);
        return;
      }
      form.reset();
      setStatus('ok');
      router.refresh();
    } catch {
      setStatus('error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-muted">{t('suggestName')}</span>
          <input name="name" required maxLength={60} className="k-input mt-1 w-full" />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('suggestUrl')}</span>
          <input name="url" type="url" required maxLength={500} placeholder="https://example.com/feed" className="k-input mt-1 w-full" />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-muted">{t('suggestNote')}</span>
          <textarea name="note" maxLength={500} className="k-input mt-1 min-h-16 w-full" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="k-btn px-3 py-1.5 text-sm" disabled={busy}>
          {busy ? t('suggestSubmitting') : t('suggestSubmit')}
        </button>
        {status === 'ok' ? <span className="text-xs text-success">{t('suggestSuccess')}</span> : null}
        {status === 'duplicate' ? <span className="text-xs text-danger">{t('suggestDuplicate')}</span> : null}
        {status === 'invalid_input' || status === 'error' ? (
          <span className="text-xs text-danger">{t('suggestInvalid')}</span>
        ) : null}
      </div>
    </form>
  );
}
