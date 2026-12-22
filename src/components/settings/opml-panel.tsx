'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { importOpmlAction } from '@/app/[locale]/settings/actions';

export function OpmlPanel() {
  const t = useTranslations('settings.opml');
  const [pending, startTransition] = useTransition();
  const [summary, setSummary] = useState<{
    matchedCount: number;
    unmatchedCount: number;
    suggestedCount: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSummary(null);
    const form = event.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const result = await importOpmlAction(formData);
      if ('error' in result) {
        setError(t(`errors.${result.error}` as 'errors.empty'));
        return;
      }
      setSummary({
        matchedCount: result.matchedCount,
        unmatchedCount: result.unmatchedCount,
        suggestedCount: result.suggestedCount,
      });
      form.reset();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/api/opml" download="kilder-subscriptions.opml" className="k-btn-ghost px-3 py-1.5 text-xs">
          {t('export')}
        </a>
      </div>

      <form onSubmit={onSubmit} className="space-y-3 border-t border-border pt-3">
        <label className="block space-y-1 text-sm">
          <span className="text-muted">{t('importFile')}</span>
          <input
            type="file"
            name="opml"
            accept=".opml,.xml,text/xml,application/xml,text/x-opml"
            required
            className="k-input text-xs"
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            name="suggestUnmatched"
            value="true"
            className="h-4 w-4 accent-[var(--k-accent)]"
          />
          {t('suggestUnmatched')}
        </label>
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
        {summary ? (
          <p className="text-xs text-success">{t('summary', summary)}</p>
        ) : null}
        <button type="submit" disabled={pending} className="k-btn px-3 py-1.5 text-xs">
          {t('importSubmit')}
        </button>
      </form>
    </div>
  );
}
