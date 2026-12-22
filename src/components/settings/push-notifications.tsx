'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { subscribePushAction, sendTestPushAction, unsubscribePushAction } from '@/app/[locale]/settings/actions';

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const buffer = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return view;
}

export function PushNotifications({ publicKey }: { publicKey: string | null }) {
  const t = useTranslations('settings.push');
  const [status, setStatus] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  async function enable() {
    if (!publicKey || !supported) return;
    setBusy(true);
    setStatus('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatus(t('denied'));
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      const formData = new FormData();
      formData.set('subscription', JSON.stringify(subscription.toJSON()));
      formData.set('userAgent', navigator.userAgent);
      const result = await subscribePushAction(formData);
      setStatus('error' in result ? t('error') : t('enabled'));
    } catch {
      setStatus(t('error'));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setStatus('');
    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        const formData = new FormData();
        formData.set('endpoint', existing.endpoint);
        await unsubscribePushAction(formData);
        await existing.unsubscribe();
      }
      setStatus(t('disabled'));
    } catch {
      setStatus(t('error'));
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setStatus('');
    try {
      const result = await sendTestPushAction();
      setStatus('error' in result ? t(`errors.${result.error}`) : t('sent'));
    } catch {
      setStatus(t('error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="max-w-prose text-sm text-muted">{t('lead')}</p>
      {!publicKey ? (
        <p className="text-sm text-warning">{t('notConfigured')}</p>
      ) : !supported ? (
        <p className="text-sm text-muted">{t('unsupported')}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="k-btn px-3 py-1.5 text-sm" disabled={busy} onClick={enable}>
            {t('enable')}
          </button>
          <button type="button" className="k-btn-ghost px-3 py-1.5 text-sm" disabled={busy} onClick={test}>
            {t('test')}
          </button>
          <button type="button" className="k-btn-ghost px-3 py-1.5 text-sm" disabled={busy} onClick={disable}>
            {t('disable')}
          </button>
        </div>
      )}
      {status ? <p className="text-xs text-muted">{status}</p> : null}
      <p className="text-xs text-muted">{t('iosHint')}</p>
    </div>
  );
}
