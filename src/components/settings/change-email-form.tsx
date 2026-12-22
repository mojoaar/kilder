'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { authClient } from '@/lib/auth-client';

export function ChangeEmailForm({ currentEmail }: { currentEmail: string }) {
  const t = useTranslations('settings.email');
  const [newEmail, setNewEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'sent' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed || trimmed === currentEmail.toLowerCase()) return;
    setStatus('saving');
    setErrorMessage(null);
    const result = await authClient.changeEmail({
      newEmail: trimmed,
      callbackURL: '/settings',
    });
    if (result.error) {
      setStatus('error');
      setErrorMessage(result.error.message ?? t('error'));
      return;
    }
    setNewEmail('');
    setStatus('sent');
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md space-y-3">
      <p className="text-xs text-muted">
        {t('current')}: <span className="font-mono text-fg">{currentEmail}</span>
      </p>
      <div className="space-y-1">
        <label htmlFor="new-email" className="block text-sm font-medium">
          {t('new')}
        </label>
        <input
          id="new-email"
          type="email"
          required
          maxLength={200}
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          placeholder="you@example.com"
          className="k-input"
        />
      </div>
      {status === 'sent' ? (
        <p role="status" className="text-sm text-accent">
          {t('sent')}
        </p>
      ) : null}
      {status === 'error' ? (
        <p role="alert" className="text-sm text-danger">
          {errorMessage ?? t('error')}
        </p>
      ) : null}
      <button type="submit" disabled={status === 'saving'} className="k-btn">
        {t('save')}
      </button>
    </form>
  );
}
