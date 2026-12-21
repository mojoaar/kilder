'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { setRoleAction, verifyUserAction } from '@/app/[locale]/admin/actions';

export type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  twoFactorEnabled: boolean;
  emailVerified: boolean;
};

export function UsersTable({ users }: { users: AdminUserRow[] }) {
  const t = useTranslations('admin.users');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function onVerify(userId: string) {
    setError(null);
    setBusyId(userId);
    try {
      const formData = new FormData();
      formData.set('targetUserId', userId);
      const result = await verifyUserAction(formData);
      if ('error' in result) setError(t('verifyError'));
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }


  return (
    <div className="space-y-2">
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="font-mono text-xs uppercase text-muted">
            <tr>
              <th className="py-2 pr-3">{t('name')}</th>
              <th className="py-2 pr-3">{t('email')}</th>
              <th className="py-2 pr-3">{t('role')}</th>
              <th className="py-2 pr-3">{t('verified')}</th>
              <th className="py-2">{t('mfa')}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((row) => (
              <tr key={row.id} className="border-t border-border">
                <td className="py-2 pr-3">{row.name}</td>
                <td className="py-2 pr-3 text-xs text-muted">{row.email}</td>
                <td className="py-2 pr-3">
                  <RoleSelect
                    row={row}
                    onError={(code) => setError(t(`errors.${code as 'last_admin'}`))}
                    labels={{ admin: t('roleAdmin'), user: t('roleUser') }}
                  />
                </td>
                <td className="py-2 pr-3">
                  {row.emailVerified ? (
                    <span className="rounded border border-success px-1.5 py-0.5 text-xs text-success">
                      {t('verifiedYes')}
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-warning px-1.5 py-0.5 text-xs text-warning">
                        {t('verifiedPending')}
                      </span>
                      <button
                        type="button"
                        className="k-btn-ghost px-2 py-1 text-xs"
                        disabled={busyId === row.id}
                        onClick={() => onVerify(row.id)}
                      >
                        {busyId === row.id ? t('verifying') : t('verify')}
                      </button>
                    </div>
                  )}
                </td>
                <td className="py-2">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-xs ${
                      row.twoFactorEnabled ? 'border-success text-success' : 'border-border text-muted'
                    }`}
                  >
                    {row.twoFactorEnabled ? t('yes') : t('no')}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RoleSelect({
  row,
  onError,
  labels,
}: {
  row: AdminUserRow;
  onError: (code: string) => void;
  labels: { admin: string; user: string };
}) {
  const router = useRouter();
  const [value, setValue] = useState(row.role === 'admin' ? 'admin' : 'user');
  const [pending, setPending] = useState(false);

  async function changeRole(next: string) {
    const previous = row.role === 'admin' ? 'admin' : 'user';
    setValue(next);
    setPending(true);
    const formData = new FormData();
    formData.set('targetUserId', row.id);
    formData.set('role', next);
    try {
      const result = await setRoleAction(formData);
      if ('error' in result) {
        setValue(previous);
        onError(result.error);
      } else {
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <select
        name="role"
        value={value}
        disabled={pending}
        className="k-input w-auto py-1 text-xs"
        onChange={(event) => {
          void changeRole(event.target.value);
        }}
      >
        <option value="user">{labels.user}</option>
        <option value="admin">{labels.admin}</option>
      </select>
    </form>
  );
}
