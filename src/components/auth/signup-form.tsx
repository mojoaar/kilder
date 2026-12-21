'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { authClient } from '@/lib/auth-client';

export function SignupForm() {
  const t = useTranslations('auth.signup');
  const tf = useTranslations('fields');
  const tv = useTranslations('validation');
  const tc = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    if (!name || !email || password.length < 8) {
      setError(!email ? tv('required') : password.length < 8 ? tv('passwordMin') : tv('required'));
      return;
    }
    setPending(true);
    setError(null);
    const prefix = locale === 'en' ? '' : `/${locale}`;
    const { error: authError } = await authClient.signUp.email({
      name,
      email,
      password,
      locale,
      callbackURL: `${prefix}/verify-email?verified=1`,
    });
    setPending(false);
    if (authError) {
      setError(authError.message ?? tc('error'));
      return;
    }
    router.push('/verify-email');
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <label className="block space-y-1">
        <span className="k-eyebrow">{tf('name')}</span>
        <input name="name" autoComplete="name" className="k-input" required />
      </label>
      <label className="block space-y-1">
        <span className="k-eyebrow">{tf('email')}</span>
        <input name="email" type="email" autoComplete="email" className="k-input" required />
      </label>
      <label className="block space-y-1">
        <span className="k-eyebrow">{tf('password')}</span>
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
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
