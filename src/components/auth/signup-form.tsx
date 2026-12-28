'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { authClient } from '@/lib/auth-client';
import { TURNSTILE_ERROR_MESSAGE } from '@/lib/turnstile';
import { TurnstileWidget } from './turnstile-widget';

export function SignupForm({ turnstileSiteKey, nonce }: { turnstileSiteKey?: string; nonce?: string }) {
  const t = useTranslations('auth.signup');
  const tf = useTranslations('fields');
  const tv = useTranslations('validation');
  const tc = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [captchaError, setCaptchaError] = useState(false);
  const captchaEnabled = Boolean(turnstileSiteKey);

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
    if (captchaEnabled && !captchaToken) {
      setError(t('turnstileFailed'));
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
      ...(captchaEnabled && captchaToken
        ? { fetchOptions: { headers: { 'x-captcha-response': captchaToken } } }
        : {}),
    });
    setPending(false);
    if (authError) {
      if (captchaEnabled) {
        setCaptchaToken(null);
        setCaptchaResetKey((key) => key + 1);
      }
      setError(
        captchaEnabled && authError.message === TURNSTILE_ERROR_MESSAGE
          ? t('turnstileFailed')
          : (authError.message ?? tc('error')),
      );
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
      {captchaEnabled && turnstileSiteKey ? (
        <div className="space-y-1">
          <TurnstileWidget
            siteKey={turnstileSiteKey}
            nonce={nonce}
            resetKey={captchaResetKey}
            onToken={(token) => {
              setCaptchaToken(token);
              if (token) setCaptchaError(false);
            }}
            onError={() => {
              setCaptchaToken(null);
              setCaptchaError(true);
            }}
          />
          {captchaError ? <p className="text-xs text-danger">{t('turnstileFailed')}</p> : null}
        </div>
      ) : null}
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
