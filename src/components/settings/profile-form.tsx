'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { authClient } from '@/lib/auth-client';

export function ProfileForm({ name }: { name: string }) {
  const t = useTranslations('settings.profile');
  const [value, setValue] = useState(name);
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('idle');
    const { error } = await authClient.updateUser({ name: value.trim() });
    setStatus(error ? 'error' : 'saved');
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label className="block text-sm">
        <span className="text-muted">{t('name')}</span>
        <input
          className="k-input mt-1 w-full"
          name="name"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          required
          minLength={1}
          maxLength={80}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="k-btn" disabled={value.trim().length === 0}>
          {t('save')}
        </button>
        {status === 'saved' ? <span className="text-xs text-success">{t('saved')}</span> : null}
        {status === 'error' ? <span className="text-xs text-danger">{t('error')}</span> : null}
      </div>
    </form>
  );
}
