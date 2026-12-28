'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { sendTestEmailAction, updateSettingsAction } from '@/app/[locale]/admin/actions';
import { THEMES } from '@/lib/theme';
import { WIDTHS } from '@/lib/layout';
import type { Settings } from '@/server/settings/service';

export function SiteSettingsForm({
  settings,
  hasResendKey = false,
  hasTurnstileSecret = false,
  testEmail,
}: {
  settings: Settings;
  hasResendKey?: boolean;
  hasTurnstileSecret?: boolean;
  testEmail: string;
}) {
  const t = useTranslations('admin.settings');
  const tThemes = useTranslations('settings.appearance.themes');
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [busy, setBusy] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  async function onTestEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTestStatus('sending');
    const result = await sendTestEmailAction(new FormData(event.currentTarget));
    if ('error' in result) {
      setTestStatus('error');
    } else {
      setTestStatus('sent');
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('idle');
    setBusy(true);
    try {
      const result = await updateSettingsAction(new FormData(event.currentTarget));
      if ('error' in result) {
        setStatus('error');
        return;
      }
      setStatus('saved');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          <span className="text-muted">{t('siteDescription')}</span>
          <textarea
            name="siteDescription"
            defaultValue={settings.siteDescription}
            className="k-input mt-1 min-h-16 w-full"
            maxLength={300}
            required
          />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('siteName')}</span>
          <input
            name="siteName"
            defaultValue={settings.siteName}
            className="k-input mt-1 w-full"
            maxLength={60}
            required
          />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('defaultTheme')}</span>
          <select name="defaultTheme" defaultValue={settings.defaultTheme} className="k-input mt-1 w-full">
            {THEMES.map((theme) => (
              <option key={theme} value={theme}>
                {tThemes(theme)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('defaultWidth')}</span>
          <select name="defaultWidth" defaultValue={settings.defaultWidth} className="k-input mt-1 w-full">
            {WIDTHS.map((width) => (
              <option key={width} value={width}>
                {t(`defaultWidth_${width}` as 'defaultWidth_narrow')}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('scrapeIntervalMinutes')}</span>
          <input
            name="scrapeIntervalMinutes"
            type="number"
            min={1}
            max={1440}
            defaultValue={settings.scrapeIntervalMinutes}
            className="k-input mt-1 w-full"
            required
          />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('retentionDays')}</span>
          <input
            name="retentionDays"
            type="number"
            min={1}
            max={365}
            defaultValue={settings.retentionDays}
            className="k-input mt-1 w-full"
            required
          />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('feedMaxItems')}</span>
          <input
            name="feedMaxItems"
            type="number"
            min={1}
            max={500}
            defaultValue={settings.feedMaxItems}
            className="k-input mt-1 w-full"
            required
          />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('pageSize')}</span>
          <input
            name="pageSize"
            type="number"
            min={5}
            max={200}
            defaultValue={settings.pageSize}
            className="k-input mt-1 w-full"
            required
          />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('retentionMaxItems')}</span>
          <input
            name="retentionMaxItems"
            type="number"
            min={1}
            max={1000}
            defaultValue={settings.retentionMaxItems}
            className="k-input mt-1 w-full"
            required
          />
        </label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input
            name="registrationOpen"
            type="checkbox"
            defaultChecked={settings.registrationOpen}
            className="h-4 w-4 accent-[var(--k-accent)]"
          />
          <span>{t('registrationOpen')}</span>
        </label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input
            name="showTags"
            type="checkbox"
            defaultChecked={settings.showTags}
            className="h-4 w-4 accent-[var(--k-accent)]"
          />
          <span>{t('showTags')}</span>
        </label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input
            name="failureAlerts"
            type="checkbox"
            defaultChecked={settings.failureAlerts}
            className="h-4 w-4 accent-[var(--k-accent)]"
          />
          <span>{t('failureAlerts')}</span>
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="hidden" name="seasonalEffects" value="false" />
          <input
            name="seasonalEffects"
            type="checkbox"
            value="true"
            defaultChecked={settings.seasonalEffects}
            className="h-4 w-4 accent-[var(--k-accent)]"
          />
          <span>{t('seasonalEffects')}</span>
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('emailTransport')}</span>
          <select name="emailTransport" defaultValue={settings.emailTransport} className="k-input mt-1 w-full">
            <option value="auto">{t('emailTransportAuto')}</option>
            <option value="resend">{t('emailTransportResend')}</option>
            <option value="file">{t('emailTransportFile')}</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('emailFrom')}</span>
          <input
            name="emailFrom"
            type="text"
            defaultValue={settings.emailFrom}
            className="k-input mt-1 w-full"
            maxLength={200}
            required
          />
        </label>
        <div className="block text-sm sm:col-span-2">
          <label className="block">
            <span className="text-muted">{t('resendApiKey')}</span>
            <input
              name="resendApiKey"
              type="password"
              autoComplete="off"
              placeholder={hasResendKey ? t('resendApiKeySet') : 're_...'}
              className="k-input mt-1 w-full"
              maxLength={200}
            />
          </label>
          {hasResendKey ? (
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-muted">
              <input name="clearResendApiKey" type="checkbox" value="true" className="h-3.5 w-3.5 accent-[var(--k-accent)]" />
              <span>{t('clearResendApiKey')}</span>
            </label>
          ) : null}
          <span className="mt-1 block text-xs text-muted">{t('resendApiKeyHint')}</span>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="hidden" name="turnstileEnabled" value="false" />
          <input
            name="turnstileEnabled"
            type="checkbox"
            value="true"
            defaultChecked={settings.turnstileEnabled}
            className="h-4 w-4 accent-[var(--k-accent)]"
          />
          <span>{t('turnstileEnabled')}</span>
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('turnstileSiteKey')}</span>
          <input
            name="turnstileSiteKey"
            type="text"
            autoComplete="off"
            placeholder="0x..."
            defaultValue={settings.turnstileSiteKey}
            className="k-input mt-1 w-full"
            maxLength={200}
          />
        </label>
        <div className="block text-sm">
          <label className="block">
            <span className="text-muted">{t('turnstileSecretKey')}</span>
            <input
              name="turnstileSecretKey"
              type="password"
              autoComplete="off"
              placeholder={hasTurnstileSecret ? t('turnstileSecretKeySet') : '0x...'}
              className="k-input mt-1 w-full"
              maxLength={200}
            />
          </label>
          {hasTurnstileSecret ? (
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-muted">
              <input
                name="clearTurnstileSecretKey"
                type="checkbox"
                value="true"
                className="h-3.5 w-3.5 accent-[var(--k-accent)]"
              />
              <span>{t('clearTurnstileSecretKey')}</span>
            </label>
          ) : null}
        </div>
        <span className="block text-xs text-muted sm:col-span-2">{t('turnstileHint')}</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="k-btn px-3 py-1.5 text-sm" disabled={busy}>
          {t('save')}
        </button>
        {status === 'saved' ? <span className="text-sm text-success">{t('saved')}</span> : null}
        {status === 'error' ? <span className="text-sm text-danger">{t('error')}</span> : null}
      </div>
    </form>
    <form onSubmit={onTestEmail} className="mt-5 space-y-2 border-t border-border pt-4">
      <p className="font-mono text-xs tracking-wide text-muted uppercase">{t('testEmailTitle')}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block text-sm">
          <span className="text-muted">{t('testEmailTo')}</span>
          <input
            name="to"
            type="email"
            defaultValue={testEmail}
            className="k-input mt-1 w-64"
            required
          />
        </label>
        <button type="submit" className="k-btn-ghost px-3 py-1.5 text-sm" disabled={testStatus === 'sending'}>
          {testStatus === 'sending' ? t('testEmailSending') : t('testEmailSend')}
        </button>
        {testStatus === 'sent' ? <span className="text-sm text-success">{t('testEmailSent')}</span> : null}
        {testStatus === 'error' ? <span className="text-sm text-danger">{t('testEmailError')}</span> : null}
      </div>
      <p className="text-xs text-muted">{t('testEmailHint')}</p>
    </form>
    </>
  );
}
