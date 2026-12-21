'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import { authClient } from '@/lib/auth-client';

type Intent = 'enable' | 'disable' | 'regenerate';
type Step = 'idle' | 'password' | 'totp' | 'codes';

function secretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get('secret') ?? '';
  } catch {
    return '';
  }
}

export function MfaSection({ enabled }: { enabled: boolean }) {
  const t = useTranslations('settings.mfa');
  const router = useRouter();
  const [step, setStep] = useState<Step>('idle');
  const [intent, setIntent] = useState<Intent>('enable');
  const [password, setPassword] = useState('');
  const [totpUri, setTotpUri] = useState('');
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  function begin(nextIntent: Intent) {
    setIntent(nextIntent);
    setError(false);
    setPassword('');
    setStep('password');
  }

  function finish() {
    setStep('idle');
    setIntent('enable');
    setPassword('');
    setCode('');
    setTotpUri('');
    setBackupCodes([]);
    setError(false);
    router.refresh();
  }

  async function onPasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(false);
    setBusy(true);
    try {
      if (intent === 'enable') {
        const { data, error: err } = await authClient.twoFactor.enable({ password, method: 'totp' });
        if (err || !data || !('totpURI' in data)) {
          setError(true);
          return;
        }
        setTotpUri(data.totpURI);
        setBackupCodes(data.backupCodes ?? []);
        setPassword('');
        setStep('totp');
      } else if (intent === 'disable') {
        const { error: err } = await authClient.twoFactor.disable({ password });
        if (err) {
          setError(true);
          return;
        }
        finish();
      } else {
        const { data, error: err } = await authClient.twoFactor.generateBackupCodes({ password });
        if (err || !data) {
          setError(true);
          return;
        }
        setBackupCodes(data.backupCodes ?? []);
        setPassword('');
        setStep('codes');
      }
    } finally {
      setBusy(false);
    }
  }

  async function onTotpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(false);
    setBusy(true);
    try {
      const { error: err } = await authClient.twoFactor.verifyTotp({ code: code.trim() });
      if (err) {
        setError(true);
        return;
      }
      setCode('');
      setStep('codes');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const secret = secretFromUri(totpUri);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{enabled ? t('statusOn') : t('statusOff')}</p>

      {step === 'idle' ? (
        <div className="flex flex-wrap gap-2">
          {enabled ? (
            <>
              <button type="button" className="k-btn-ghost px-3 py-1.5 text-xs" onClick={() => begin('regenerate')}>
                {t('regenerate')}
              </button>
              <button type="button" className="k-btn-ghost px-3 py-1.5 text-xs" onClick={() => begin('disable')}>
                {t('disable')}
              </button>
            </>
          ) : (
            <button type="button" className="k-btn" onClick={() => begin('enable')}>
              {t('enable')}
            </button>
          )}
        </div>
      ) : null}

      {step === 'password' ? (
        <form onSubmit={onPasswordSubmit} className="space-y-3">
          <label className="block max-w-xs text-sm">
            <span className="text-muted">{t('passwordPrompt')}</span>
            <input
              className="k-input mt-1 w-full"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoFocus
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="k-btn" disabled={busy}>
              {intent === 'enable' ? t('enable') : intent === 'disable' ? t('disable') : t('regenerate')}
            </button>
            <button type="button" className="k-btn-ghost px-3 py-1.5 text-xs" onClick={() => setStep('idle')}>
              {t('done')}
            </button>
          </div>
        </form>
      ) : null}

      {step === 'totp' ? (
        <form onSubmit={onTotpSubmit} className="space-y-4">
          <p className="max-w-prose text-sm text-muted">{t('scan')}</p>
          <div className="inline-block rounded bg-white p-3">
            <QRCodeSVG value={totpUri} size={180} />
          </div>
          {secret ? (
            <p className="text-xs text-muted">
              {t('secret')}: <code className="select-all text-text">{secret}</code>
            </p>
          ) : null}
          <label className="block max-w-xs text-sm">
            <span className="text-muted">{t('code')}</span>
            <input
              className="k-input mt-1 w-full font-mono tracking-widest"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
              autoFocus
            />
          </label>
          <button type="submit" className="k-btn" disabled={busy || code.trim().length < 6}>
            {t('activate')}
          </button>
        </form>
      ) : null}

      {step === 'codes' && backupCodes.length > 0 ? (
        <div className="space-y-3">
          <h3 className="font-mono text-sm font-bold">{t('backupTitle')}</h3>
          <p className="text-sm text-muted">{t('backupLead')}</p>
          <ul className="grid max-w-sm grid-cols-2 gap-1 font-mono text-sm">
            {backupCodes.map((backupCode) => (
              <li key={backupCode} className="rounded border border-border px-2 py-1">
                {backupCode}
              </li>
            ))}
          </ul>
          <button type="button" className="k-btn" onClick={finish}>
            {t('done')}
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="text-xs text-danger" role="alert">
          {t('error')}
        </p>
      ) : null}
    </div>
  );
}
