'use client';

import { useState, useTransition } from 'react';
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
  // Controlled, and the action is called from a transition so React's form-action
  // reset (which snaps native selects back to their first option) never runs.
  const [mode, setMode] = useState<DisplayMode>(displayMode);
  const [, startTransition] = useTransition();

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <label className="flex items-center gap-2 text-xs text-muted">
        <span>{t('mode')}</span>
        <select
          name="displayMode"
          value={mode}
          className="k-input w-auto py-1 text-xs"
          onChange={(event) => {
            const next = event.target.value as DisplayMode;
            setMode(next);
            const formData = new FormData();
            formData.set('sourceId', sourceId);
            formData.set('displayMode', next);
            startTransition(async () => {
              await setDisplayModeAction(formData);
            });
          }}
        >
          <option value="headline">{t('modeHeadline')}</option>
          <option value="teaser">{t('modeTeaser')}</option>
        </select>
      </label>
    </form>
  );
}
