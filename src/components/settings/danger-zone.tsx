'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { deleteAccountAction } from '@/app/[locale]/settings/actions';

export function DangerZone() {
  const t = useTranslations('settings.danger');
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'busy' | 'error_password' | 'error_confirm' | 'error_last_admin'>('idle');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('busy');
    const result = await deleteAccountAction(new FormData(event.currentTarget));
    if ('error' in result) {
      if (result.error === 'confirm_mismatch') setStatus('error_confirm');
      else if (result.error === 'last_admin') setStatus('error_last_admin');
      else setStatus('error_password');
      return;
    }
    router.push('/');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid max-w-md gap-3">
        <label className="block text-sm">
          <span className="text-muted">{t('password')}</span>
          <input name="password" type="password" autoComplete="current-password" className="k-input mt-1 w-full" required />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('confirm')}</span>
          <input name="confirm" type="text" autoComplete="off" placeholder="DELETE" className="k-input mt-1 w-full" required />
          <span className="mt-1 block text-xs text-muted">{t('confirmHint')}</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="k-btn border-danger px-3 py-1.5 text-sm text-danger" disabled={status === 'busy'}>
          {status === 'busy' ? t('deleting') : t('submit')}
        </button>
        {status === 'error_password' ? <span className="text-xs text-danger">{t('errorPassword')}</span> : null}
        {status === 'error_confirm' ? <span className="text-xs text-danger">{t('errorConfirm')}</span> : null}
        {status === 'error_last_admin' ? <span className="text-xs text-danger">{t('errorLastAdmin')}</span> : null}
      </div>
    </form>
  );
}
