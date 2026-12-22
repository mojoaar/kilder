'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import {
  approveAndCreateSourceAction,
  previewRssSourceAction,
  reviewSuggestionAction,
} from '@/app/[locale]/admin/actions';
import type { PreviewResult } from '@/server/sources/preview';
import type { AdminSuggestionView } from '@/server/suggestions/service';

export function SuggestionReviewRow({
  suggestion: s,
  createdLabel,
}: {
  suggestion: AdminSuggestionView;
  createdLabel: string;
}) {
  const t = useTranslations('admin.suggestions');
  const tSources = useTranslations('admin.sources');
  const [name, setName] = useState(s.name);
  const [feedUrl, setFeedUrl] = useState(s.url);
  const [adminNote, setAdminNote] = useState(s.adminNote ?? '');
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewPending, startPreview] = useTransition();
  const [approvePending, startApprove] = useTransition();

  function onTestFeed() {
    if (!feedUrl.trim()) return;
    setPreview(null);
    startPreview(async () => {
      const res = await previewRssSourceAction(feedUrl);
      setPreview(res);
    });
  }

  function onApprove() {
    setError(null);
    startApprove(async () => {
      const fd = new FormData();
      fd.set('id', s.id);
      fd.set('name', name);
      fd.set('feedUrl', feedUrl);
      fd.set('adminNote', adminNote);
      const res = await approveAndCreateSourceAction(fd);
      if ('error' in res) setError(t('approveError'));
    });
  }

  return (
    <div className="k-card space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{s.name}</span>
          <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[11px] text-muted">
            {t(`status_${s.status}`)}
          </span>
          <a
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-mono text-xs text-muted underline"
          >
            {s.url}
          </a>
        </div>
        <span className="font-mono text-xs text-muted">
          {s.userName ? `${s.userName} (${s.userEmail})` : s.userEmail} · {createdLabel}
        </span>
      </div>
      {s.note ? <p className="text-sm text-muted">{s.note}</p> : null}

      {s.status === 'pending' ? (
        <div className="grid gap-2 rounded border border-border bg-surface-2 p-3 sm:grid-cols-6">
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-xs text-muted">{tSources('name')}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              className="k-input"
            />
          </label>
          <label className="block space-y-1 sm:col-span-4">
            <span className="text-xs text-muted">{tSources('feedUrl')}</span>
            <input
              type="url"
              value={feedUrl}
              onChange={(e) => {
                setFeedUrl(e.target.value);
                setPreview(null);
              }}
              className="k-input"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-6">
            <button
              type="button"
              disabled={previewPending || !feedUrl.trim()}
              onClick={onTestFeed}
              className="k-btn-ghost"
            >
              {previewPending ? tSources('testingFeed') : tSources('testFeed')}
            </button>
            <button
              type="button"
              disabled={approvePending || !name.trim() || !feedUrl.trim()}
              onClick={onApprove}
              className="k-btn"
            >
              {approvePending ? t('approving') : t('approveAdd')}
            </button>
            {error ? <span className="text-xs text-danger">{error}</span> : null}
          </div>
          {preview ? (
            <div className="text-xs sm:col-span-6">
              {preview.ok ? (
                <div className="space-y-1">
                  <p className="font-mono text-muted">{tSources('previewCount', { count: preview.itemCount })}</p>
                  <ul className="space-y-0.5">
                    {preview.sample.map((item) => (
                      <li key={item.url} className="truncate">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline"
                        >
                          {item.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-danger">{tSources('previewError', { message: preview.error })}</p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      <form
        action={async (formData) => {
          await reviewSuggestionAction(formData);
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <input type="hidden" name="id" value={s.id} />
        <label className="block space-y-1">
          <span className="text-xs text-muted">{t('status')}</span>
          <select
            name="status"
            defaultValue={s.status === 'denied' ? 'denied' : 'done'}
            className="k-input"
          >
            <option value="done">{t('status_done')}</option>
            <option value="denied">{t('status_denied')}</option>
          </select>
        </label>
        <label className="min-w-56 flex-1 space-y-1">
          <span className="text-xs text-muted">{t('adminNote')}</span>
          <input
            name="adminNote"
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
            maxLength={500}
            className="k-input"
          />
        </label>
        <button type="submit" className="k-btn-ghost">
          {t('save')}
        </button>
      </form>
    </div>
  );
}
