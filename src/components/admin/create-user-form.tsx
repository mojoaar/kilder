'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createUserAction } from '@/app/[locale]/admin/actions';

export function CreateUserForm() {
  const t = useTranslations('admin.users');
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'created' | 'invalid_input' | 'duplicate_email' | 'error'>('idle');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setStatus('idle');
    setBusy(true);
    try {
      const result = await createUserAction(new FormData(form));
      if ('error' in result) {
        setStatus(result.error === 'duplicate_email' || result.error === 'invalid_input' ? result.error : 'error');
        return;
      }
      form.reset();
      setStatus('created');
      router.refresh();
    } catch {
      setStatus('error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm">
          <span className="text-muted">{t('name')}</span>
          <input name="name" required maxLength={80} className="k-input mt-1 w-full" />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('email')}</span>
          <input name="email" type="email" required maxLength={200} className="k-input mt-1 w-full" />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('createPassword')}</span>
          <input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" className="k-input mt-1 w-full" />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('role')}</span>
          <select name="role" defaultValue="user" className="k-input mt-1 w-full">
            <option value="user">{t('roleUser')}</option>
            <option value="admin">{t('roleAdmin')}</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="k-btn px-3 py-1.5 text-sm" disabled={busy}>
          {busy ? t('creating') : t('createSubmit')}
        </button>
        {status === 'created' ? <span className="text-xs text-success">{t('created')}</span> : null}
        {status === 'duplicate_email' ? <span className="text-xs text-danger">{t('errors.duplicate_email')}</span> : null}
        {status === 'invalid_input' ? <span className="text-xs text-danger">{t('errors.invalid_input')}</span> : null}
        {status === 'error' ? <span className="text-xs text-danger">{t('errors.forbidden')}</span> : null}
      </div>
    </form>
  );
}
