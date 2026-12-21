'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { authClient } from '@/lib/auth-client';

export function ResendVerificationForm({ callbackURL }: { callbackURL: string }) {
  const t = useTranslations('auth.login');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'limited'>('idle');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim();
    setStatus('sending');
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL });
    setStatus(error ? 'limited' : 'sent');
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-2 border-t border-border pt-4">
      <p className="font-mono text-xs tracking-wide text-muted uppercase">{t('resendVerification')}</p>
      <p className="text-xs text-muted">{t('resendLead')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          className="k-input min-w-0 flex-1 py-1.5 text-sm"
        />
        <button type="submit" className="k-btn-ghost px-3 py-1.5 text-sm" disabled={status === 'sending'}>
          {t('resendSubmit')}
        </button>
      </div>
      {status === 'sent' ? <p className="text-xs text-success">{t('resendSent')}</p> : null}
      {status === 'limited' ? <p className="text-xs text-danger">{t('resendRateLimited')}</p> : null}
    </form>
  );
}
