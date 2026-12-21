'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { authClient } from '@/lib/auth-client';

type Step = 'credentials' | 'totp' | 'backup';

export function LoginForm() {
  const t = useTranslations('auth.login');
  const tf = useTranslations('fields');
  const router = useRouter();
  const [step, setStep] = useState<Step>('credentials');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function finish() {
    router.push('/');
    router.refresh();
  }

  async function onCredentials(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    setPending(true);
    setError(null);
    const { data, error: authError } = await authClient.signIn.email({ email, password });
    setPending(false);
    if (authError) {
      setError(t('error'));
      return;
    }
    if (data && 'twoFactorRedirect' in data && data.twoFactorRedirect) {
      setStep('totp');
      return;
    }
    finish();
  }

  async function onCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '').trim();
    setPending(true);
    setError(null);
    const { error: authError } =
      step === 'backup'
        ? await authClient.twoFactor.verifyBackupCode({ code })
        : await authClient.twoFactor.verifyTotp({ code });
    setPending(false);
    if (authError) {
      setError(t('mfaError'));
      return;
    }
    finish();
  }

  if (step === 'totp' || step === 'backup') {
    const backup = step === 'backup';
    return (
      <div className="space-y-4">
        <div>
          <h2 className="font-mono text-lg">{backup ? t('backupTitle') : t('mfaTitle')}</h2>
          <p className="mt-1 text-sm text-muted">{backup ? t('backupLead') : t('mfaLead')}</p>
        </div>
        <form onSubmit={onCode} className="space-y-4">
          <label className="block space-y-1">
            <span className="k-eyebrow">{tf('code')}</span>
            <input
              name="code"
              inputMode={backup ? 'text' : 'numeric'}
              autoComplete="one-time-code"
              className="k-input font-mono"
              required
              autoFocus
            />
          </label>
          {error ? (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="k-btn w-full" disabled={pending}>
            {backup ? t('backupSubmit') : t('verify')}
          </button>
        </form>
        <button
          type="button"
          className="text-sm text-accent underline-offset-4 hover:underline"
          onClick={() => {
            setError(null);
            setStep(backup ? 'totp' : 'backup');
          }}
        >
          {backup ? t('verify') : t('backupLink')}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onCredentials} className="space-y-4" noValidate>
      <label className="block space-y-1">
        <span className="k-eyebrow">{tf('email')}</span>
        <input name="email" type="email" autoComplete="email" className="k-input" required />
      </label>
      <label className="block space-y-1">
        <span className="k-eyebrow">{tf('password')}</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          className="k-input"
          required
        />
      </label>
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="k-btn w-full" disabled={pending}>
        {t('submit')}
      </button>
    </form>
  );
}
