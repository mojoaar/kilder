'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { authClient } from '@/lib/auth-client';

export function LoginForm() {
  const t = useTranslations('auth.login');
  const tf = useTranslations('fields');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    setPending(true);
    setError(null);
    const { error: authError } = await authClient.signIn.email({ email, password });
    setPending(false);
    if (authError) {
      setError(t('error'));
      return;
    }
    router.push('/');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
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
