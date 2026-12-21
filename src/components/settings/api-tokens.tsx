'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createTokenAction, revokeTokenAction } from '@/app/[locale]/settings/actions';
import { SCOPES } from '@/lib/scopes';
import { formatDateTime } from '@/lib/datetime';

export type TokenRow = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

function shortDate(iso: string | null): string | null {
  return iso ? formatDateTime(iso) : null;
}

export function ApiTokens({ tokens }: { tokens: TokenRow[] }) {
  const t = useTranslations('settings.tokens');
  const router = useRouter();
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>(['read:me']);
  const [raw, setRaw] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  function toggleScope(scope: string, checked: boolean) {
    setSelected((current) => (checked ? [...current, scope] : current.filter((item) => item !== scope)));
  }

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setRaw(null);
    setCopied(false);
    const formData = new FormData();
    formData.set('name', name);
    for (const scope of selected) formData.append('scopes', scope);
    setBusy(true);
    try {
      const result = await createTokenAction(formData);
      if ('error' in result) {
        setError(result.error === 'invalid_name' ? t('errors.invalid_name') : t('errors.invalid_scopes'));
        return;
      }
      setRaw(result.raw);
      setName('');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function copyRaw() {
    if (!raw) return;
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
    } catch {
      // clipboard may be unavailable; the token stays visible for manual copy
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={onCreate} className="space-y-3">
        <label className="block max-w-sm text-sm">
          <span className="text-muted">{t('name')}</span>
          <input
            className="k-input mt-1 w-full"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            required
          />
        </label>
        <fieldset>
          <legend className="text-sm text-muted">{t('scopes')}</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {SCOPES.map((scope) => (
              <label key={scope} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={selected.includes(scope)}
                  onChange={(event) => toggleScope(scope, event.target.checked)}
                />
                <span>
                  <code className="text-xs text-accent">{scope}</code>
                  <span className="block text-xs text-muted">{t(`scopesLabels.${scope}`)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className="k-btn" disabled={busy || name.trim().length === 0}>
          {t('create')}
        </button>
        {error ? (
          <p className="text-xs text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </form>

      {raw ? (
        <div className="k-card space-y-2 border-accent">
          <p className="text-sm text-warning">{t('created')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded border border-border bg-field px-2 py-1 text-xs">
              {raw}
            </code>
            <button type="button" className="k-btn-ghost px-3 py-1.5 text-xs" onClick={copyRaw}>
              {copied ? t('copied') : t('copy')}
            </button>
          </div>
        </div>
      ) : null}

      {tokens.length === 0 ? (
        <p className="text-sm text-muted">{t('empty')}</p>
      ) : (
        <ul className="space-y-2">
          {tokens.map((token) => {
            const created = shortDate(token.createdAt);
            const lastUsed = shortDate(token.lastUsedAt);
            return (
              <li key={token.id} className="k-card flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold">{token.name}</span>
                    <code className="text-xs text-muted">{token.prefix}…</code>
                    {token.revokedAt ? (
                      <span className="rounded border border-border px-1.5 py-0.5 text-xs text-muted">{t('revoked')}</span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                    <span>{token.scopes.join(', ')}</span>
                    <span>
                      {t('createdAt')}: {created}
                    </span>
                    <span>
                      {t('lastUsed')}: {lastUsed ?? t('never')}
                    </span>
                  </div>
                </div>
                {!token.revokedAt ? (
                  <form action={revokeTokenAction}>
                    <input type="hidden" name="id" value={token.id} />
                    <button type="submit" className="k-btn-ghost px-3 py-1.5 text-xs">
                      {t('revoke')}
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
