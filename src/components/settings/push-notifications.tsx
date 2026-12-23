'use client';

import { useSyncExternalStore, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  subscribePushAction,
  sendTestPushAction,
  setPushQuietHoursAction,
  unsubscribePushAction,
} from '@/app/[locale]/settings/actions';

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const buffer = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return view;
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);

// Push support starts unsupported (SSR-safe) and is detected once after mount,
// so the first client snapshot matches the server and hydration stays clean.
let pushSupportSnapshot = false;

function getPushSupportServerSnapshot(): boolean {
  return false;
}

function getPushSupportSnapshot(): boolean {
  return pushSupportSnapshot;
}

function detectPushSupport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    );
  } catch {
    return false;
  }
}

function subscribePushSupport(callback: () => void): () => void {
  const next = detectPushSupport();
  if (next !== pushSupportSnapshot) {
    pushSupportSnapshot = next;
    callback();
  }
  return () => {};
}

export function PushNotifications({
  publicKey,
  quietStart = null,
  quietEnd = null,
  timeZone = 'UTC',
}: {
  publicKey: string | null;
  quietStart?: number | null;
  quietEnd?: number | null;
  timeZone?: string;
}) {
  const t = useTranslations('settings.push');
  const [status, setStatus] = useState<string>('');
  const [quietStatus, setQuietStatus] = useState<string>('');
  const [startValue, setStartValue] = useState<string>(quietStart === null ? '' : String(quietStart));
  const [endValue, setEndValue] = useState<string>(quietEnd === null ? '' : String(quietEnd));
  const [busy, setBusy] = useState(false);

  const supported = useSyncExternalStore(
    subscribePushSupport,
    getPushSupportSnapshot,
    getPushSupportServerSnapshot,
  );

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
      <form
        className="space-y-2 border-t border-border pt-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setQuietStatus('');
          try {
            const fd = new FormData(event.currentTarget);
            const res = await setPushQuietHoursAction(fd);
            setQuietStatus('error' in res ? t('error') : t('quietSaved'));
          } catch {
            setQuietStatus(t('error'));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="font-mono text-xs font-semibold">{t('quietTitle', { tz: timeZone })}</p>
        <p className="text-xs text-muted">{t('quietLead')}</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-xs">
            <span className="font-mono text-muted">{t('quietStart')}</span>
            <select
              name="quietStart"
              value={startValue}
              onChange={(e) => {
                const v = e.target.value;
                setStartValue(v);
                if (!v) setEndValue('');
                else if (!endValue) setEndValue(v === '7' ? '8' : '7');
              }}
              className="k-input py-1 text-xs"
            >
              <option value="">{t('quietOff')}</option>
              {HOURS.map((h) => (
                <option key={h} value={String(h)}>
                  {String(h).padStart(2, '0')}:00 ({timeZone})
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-mono text-muted">{t('quietEnd')}</span>
            <select
              name="quietEnd"
              value={endValue}
              onChange={(e) => {
                const v = e.target.value;
                setEndValue(v);
                if (!v) setStartValue('');
                else if (!startValue) setStartValue(v === '22' ? '23' : '22');
              }}
              className="k-input py-1 text-xs"
            >
              <option value="">{t('quietOff')}</option>
              {HOURS.map((h) => (
                <option key={h} value={String(h)}>
                  {String(h).padStart(2, '0')}:00 ({timeZone})
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={busy} className="k-btn-ghost px-3 py-1.5 text-xs">
            {t('quietSave')}
          </button>
        </div>
        {quietStatus ? <p className="text-xs text-muted">{quietStatus}</p> : null}
      </form>
    </div>
  );
}
