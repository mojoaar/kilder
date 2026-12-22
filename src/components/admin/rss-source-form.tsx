'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { createRssSourceAction, previewRssSourceAction } from '@/app/[locale]/admin/actions';
import type { PreviewResult } from '@/server/sources/preview';

export function RssSourceForm() {
  const t = useTranslations('admin.sources');
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [pending, startTransition] = useTransition();
  const [previewPending, startPreview] = useTransition();
  const [feedUrl, setFeedUrl] = useState('');
  const [preview, setPreview] = useState<PreviewResult | null>(null);

  function onTestFeed() {
    if (!feedUrl.trim()) return;
    setPreview(null);
    startPreview(async () => {
      const res = await previewRssSourceAction(feedUrl);
      setPreview(res);
    });
  }

  return (
    <form
      className="k-card grid gap-3 sm:grid-cols-6"
      action={(formData) => {
        setStatus('idle');
        startTransition(async () => {
          const res = await createRssSourceAction(formData);
          if ('error' in res) {
            setStatus('error');
          } else {
            setStatus('saved');
            setFeedUrl('');
            setPreview(null);
          }
        });
      }}
    >
      <h2 className="font-mono text-sm font-semibold sm:col-span-6">{t('addTitle')}</h2>
      <label className="block space-y-1 sm:col-span-2">
        <span className="text-xs text-muted">{t('name')}</span>
        <input name="name" required maxLength={100} className="k-input" />
      </label>
      <label className="block space-y-1 sm:col-span-2">
        <span className="text-xs text-muted">{t('feedUrl')}</span>
        <input
          name="url"
          type="url"
          required
          placeholder="https://example.com/feed.xml"
          value={feedUrl}
          onChange={(e) => {
            setFeedUrl(e.target.value);
            setPreview(null);
          }}
          className="k-input"
        />
      </label>
      <label className="block space-y-1 sm:col-span-2">
        <span className="text-xs text-muted">{t('homeUrl')}</span>
        <input name="homeUrl" type="url" placeholder="https://example.com" className="k-input" />
      </label>
      <label className="block space-y-1">
        <span className="text-xs text-muted">{t('retentionDays')}</span>
        <input name="retentionDays" type="number" min={1} max={365} placeholder="default" className="k-input" />
      </label>
      <label className="block space-y-1">
        <span className="text-xs text-muted">{t('retentionMaxItems')}</span>
        <input name="retentionMaxItems" type="number" min={10} max={10000} placeholder="default" className="k-input" />
      </label>
      <div className="flex flex-wrap items-end gap-3 sm:col-span-4">
        <button
          type="button"
          disabled={previewPending || !feedUrl.trim()}
          onClick={onTestFeed}
          className="k-btn-ghost"
        >
          {previewPending ? t('testingFeed') : t('testFeed')}
        </button>
        <button type="submit" disabled={pending} className="k-btn">
          {t('addSubmit')}
        </button>
        {status === 'saved' ? <span className="text-xs text-muted">{t('added')}</span> : null}
        {status === 'error' ? <span className="text-xs text-danger">{t('addError')}</span> : null}
      </div>
      {preview ? (
        <div className="rounded border border-border bg-surface-2 p-3 text-xs sm:col-span-6">
          {preview.ok ? (
            <div className="space-y-1.5">
              <p className="font-mono text-muted">{t('previewCount', { count: preview.itemCount })}</p>
              <ul className="space-y-1">
                {preview.sample.map((item) => (
                  <li key={item.url} className="flex flex-wrap items-baseline justify-between gap-2">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium underline"
                    >
                      {item.title}
                    </a>
                    {item.publishedAt ? (
                      <span className="font-mono text-muted">{item.publishedAt.slice(0, 16).replace('T', ' ')}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-danger">{t('previewError', { message: preview.error })}</p>
          )}
        </div>
      ) : null}
    </form>
  );
}
