'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { authClient } from '@/lib/auth-client';

export function PasswordForm() {
  const t = useTranslations('settings.password');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('idle');
    const { error } = await authClient.changePassword({
      currentPassword: current,
      newPassword: next,
      revokeOtherSessions: true,
    });
    if (error) {
      setStatus('error');
      return;
    }
    setCurrent('');
    setNext('');
    setStatus('saved');
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label className="block text-sm">
        <span className="text-muted">{t('current')}</span>
        <input
          className="k-input mt-1 w-full"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          required
        />
      </label>
      <label className="block text-sm">
        <span className="text-muted">{t('new')}</span>
        <input
          className="k-input mt-1 w-full"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={next}
          onChange={(event) => setNext(event.target.value)}
          required
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="k-btn">
          {t('save')}
        </button>
        {status === 'saved' ? <span className="text-xs text-success">{t('saved')}</span> : null}
        {status === 'error' ? <span className="text-xs text-danger">{t('error')}</span> : null}
      </div>
    </form>
  );
}
