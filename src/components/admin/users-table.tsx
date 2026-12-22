'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  deleteUserAction,
  revokeUserSessionsAction,
  setRoleAction,
  setUserBannedAction,
  verifyUserAction,
} from '@/app/[locale]/admin/actions';

export type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  twoFactorEnabled: boolean;
  emailVerified: boolean;
  banned: boolean;
};

export function UsersTable({ users }: { users: AdminUserRow[] }) {
  const t = useTranslations('admin.users');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function runUserAction(
    userId: string,
    action: (formData: FormData) => Promise<{ ok: true } | { error: string }>,
    extra: Record<string, string> = {},
  ) {
    setError(null);
    setBusyId(userId);
    try {
      const formData = new FormData();
      formData.set('targetUserId', userId);
      for (const [key, value] of Object.entries(extra)) formData.set(key, value);
      const result = await action(formData);
      if ('error' in result) setError(t(`errors.${result.error as 'last_admin'}`));
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  function onDelete(row: AdminUserRow) {
    if (!window.confirm(t('deleteConfirm', { email: row.email }))) return;
    void runUserAction(row.id, deleteUserAction);
  }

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
              <th className="py-2 pr-3 whitespace-nowrap">{t('name')}</th>
              <th className="py-2 pr-3 whitespace-nowrap">{t('email')}</th>
              <th className="py-2 pr-3 whitespace-nowrap">{t('role')}</th>
              <th className="py-2 pr-3 whitespace-nowrap">{t('verified')}</th>
              <th className="py-2 pr-3 whitespace-nowrap">{t('status')}</th>
              <th className="py-2 pr-3 whitespace-nowrap">{t('mfa')}</th>
              <th className="py-2 text-right whitespace-nowrap">{t('actions')}</th>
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
                <td className="py-2 pr-3">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-xs ${
                      row.banned ? 'border-danger text-danger' : 'border-success text-success'
                    }`}
                  >
                    {row.banned ? t('banned') : t('active')}
                  </span>
                </td>
                <td className="py-2 pr-3">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-xs ${
                      row.twoFactorEnabled ? 'border-success text-success' : 'border-border text-muted'
                    }`}
                  >
                    {row.twoFactorEnabled ? t('yes') : t('no')}
                  </span>
                </td>
                <td className="py-2 text-right">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <button
                      type="button"
                      className="k-btn-ghost px-2 py-1 text-xs"
                      disabled={busyId === row.id}
                      onClick={() =>
                        runUserAction(row.id, setUserBannedAction, { banned: row.banned ? 'false' : 'true' })
                      }
                    >
                      {row.banned ? t('unban') : t('ban')}
                    </button>
                    <button
                      type="button"
                      className="k-btn-ghost px-2 py-1 text-xs"
                      disabled={busyId === row.id}
                      onClick={() => runUserAction(row.id, revokeUserSessionsAction)}
                    >
                      {t('revokeSessions')}
                    </button>
                    <button
                      type="button"
                      className="k-btn-ghost px-2 py-1 text-xs text-danger"
                      disabled={busyId === row.id}
                      onClick={() => onDelete(row)}
                    >
                      {t('delete')}
                    </button>
                  </div>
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
