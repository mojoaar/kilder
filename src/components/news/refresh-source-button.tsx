'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { refreshSourceAction } from '@/app/[locale]/refresh-actions';

export function RefreshSourceButton({ sourceId }: { sourceId: string }) {
  const t = useTranslations('overview');
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'busy' | 'soon' | 'running' | 'error'>('idle');

  async function refresh() {
    setState('busy');
    try {
      const formData = new FormData();
      formData.set('sourceId', sourceId);
      const result = await refreshSourceAction(formData);
      if (result.ok) {
        setState('idle');
        router.refresh();
      } else if (result.error === 'cooldown') {
        setState('soon');
      } else if (result.error === 'already_running') {
        setState('running');
      } else {
        setState('error');
      }
    } catch {
      setState('error');
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        className="k-btn-ghost px-2 py-0.5 text-[11px]"
        disabled={state === 'busy'}
        onClick={() => void refresh()}
      >
        {state === 'busy' ? t('refreshing') : t('refresh')}
      </button>
      {state === 'soon' ? <span className="text-[11px] text-muted">{t('refreshSoon')}</span> : null}
      {state === 'running' ? <span className="text-[11px] text-muted">{t('refreshRunning')}</span> : null}
      {state === 'error' ? <span className="text-[11px] text-danger">{t('refreshFailed')}</span> : null}
    </span>
  );
}
