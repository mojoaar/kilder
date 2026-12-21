'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { authClient } from '@/lib/auth-client';

export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations('auth.reset');
  const tf = useTranslations('fields');
  const tv = useTranslations('validation');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    const confirm = String(form.get('confirm') ?? '');
    if (password.length < 8) {
      setError(tv('passwordMin'));
      return;
    }
    if (password !== confirm) {
      setError(tv('mismatch'));
      return;
    }
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (authError) {
      setError(t('invalid'));
      return;
    }
    router.push('/login');
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <label className="block space-y-1">
        <span className="k-eyebrow">{tf('newPassword')}</span>
        <input name="password" type="password" autoComplete="new-password" className="k-input" required />
      </label>
      <label className="block space-y-1">
        <span className="k-eyebrow">{tf('password')}</span>
        <input name="confirm" type="password" autoComplete="new-password" className="k-input" required />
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
