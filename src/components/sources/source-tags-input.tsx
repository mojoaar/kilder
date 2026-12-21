'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { setTagsAction } from '@/app/[locale]/sources/actions';

export function SourceTagsInput({ sourceId, tags }: { sourceId: string; tags: string[] }) {
  const t = useTranslations('sources');
  const [value, setValue] = useState(tags.join(', '));
  const [, startTransition] = useTransition();

  function submit() {
    const formData = new FormData();
    formData.set('sourceId', sourceId);
    formData.set('tags', value);
    startTransition(async () => {
      await setTagsAction(formData);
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
          onChange={(event) => setValue(event.target.value)}
          placeholder={t('tagsPlaceholder')}
          className="k-input w-32 py-1 text-xs"
        />
      </label>
      <button type="submit" className="k-btn-ghost px-2 py-1 text-xs">
        {t('saveTags')}
      </button>
    </form>
  );
}
