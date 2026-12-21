'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { authClient } from '@/lib/auth-client';

export function ForgotPasswordForm() {
  const t = useTranslations('auth.forgot');
  const tf = useTranslations('fields');
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim();
    setPending(true);
    await authClient.requestPasswordReset({ email, redirectTo: '/reset-password' });
    setPending(false);
    setSent(true);
  }

  if (sent) {
    return (
      <div className="space-y-2">
        <h2 className="font-mono text-lg">{t('sentTitle')}</h2>
        <p className="text-sm text-muted">{t('sentLead')}</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className="block space-y-1">
        <span className="k-eyebrow">{tf('email')}</span>
        <input name="email" type="email" autoComplete="email" className="k-input" required />
      </label>
      <button type="submit" className="k-btn w-full" disabled={pending}>
        {t('submit')}
      </button>
    </form>
  );
}
