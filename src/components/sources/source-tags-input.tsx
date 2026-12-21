'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { setTagsAction } from '@/app/[locale]/sources/actions';

export function SourceTagsInput({ sourceId, tags }: { sourceId: string; tags: string[] }) {
  const t = useTranslations('sources');
  const [value, setValue] = useState(tags.join(', '));
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [pending, startTransition] = useTransition();
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    [],
  );

  function clearHideTimer() {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }

  function submit() {
    clearHideTimer();
    setStatus('idle');
    const formData = new FormData();
    formData.set('sourceId', sourceId);
    formData.set('tags', value);
    startTransition(async () => {
      try {
        await setTagsAction(formData);
        setStatus('saved');
        clearHideTimer();
        hideTimer.current = setTimeout(() => setStatus('idle'), 5000);
      } catch {
        setStatus('error');
      }
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex items-center gap-1"
    >
      <label className="flex items-center gap-1 text-xs text-muted">
        <span>{t('tags')}</span>
        <input
          name="tags"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            clearHideTimer();
            setStatus('idle');
          }}
          placeholder={t('tagsPlaceholder')}
          className="k-input w-32 py-1 text-xs"
        />
      </label>
      <button type="submit" className="k-btn-ghost px-2 py-1 text-xs" disabled={pending}>
        {pending ? t('savingTags') : t('saveTags')}
      </button>
      {status === 'saved' ? (
        <span className="text-xs text-success" role="status">
          {t('tagsSaved')}
        </span>
      ) : null}
      {status === 'error' ? (
        <span className="text-xs text-danger" role="alert">
          {t('tagsError')}
        </span>
      ) : null}
    </form>
  );
}
