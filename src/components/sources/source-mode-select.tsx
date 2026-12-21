'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { setDisplayModeAction } from '@/app/[locale]/sources/actions';
import type { DisplayMode } from '@/server/db/schema';

export function SourceModeSelect({
  sourceId,
  displayMode,
}: {
  sourceId: string;
  displayMode: DisplayMode;
}) {
  const t = useTranslations('sources');
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form ref={formRef} action={setDisplayModeAction}>
      <input type="hidden" name="sourceId" value={sourceId} />
      <label className="flex items-center gap-2 text-xs text-muted">
        <span>{t('mode')}</span>
        <select
          name="displayMode"
          defaultValue={displayMode}
          className="k-input w-auto py-1 text-xs"
          onChange={() => formRef.current?.requestSubmit()}
        >
          <option value="headline">{t('modeHeadline')}</option>
          <option value="teaser">{t('modeTeaser')}</option>
        </select>
      </label>
    </form>
  );
}
