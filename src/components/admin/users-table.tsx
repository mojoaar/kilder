'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { setRoleAction } from '@/app/[locale]/admin/actions';

export type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  twoFactorEnabled: boolean;
};

export function UsersTable({ users }: { users: AdminUserRow[] }) {
  const t = useTranslations('admin.users');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function onChange(form: HTMLFormElement) {
    setError(null);
    const result = await setRoleAction(new FormData(form));
    if ('error' in result) {
      setError(t(`errors.${result.error as 'last_admin'}`));
    }
    router.refresh();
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
                    onChange={onChange}
                    labels={{ admin: t('roleAdmin'), user: t('roleUser') }}
                  />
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
  onChange,
  labels,
}: {
  row: AdminUserRow;
  onChange: (form: HTMLFormElement) => void;
  labels: { admin: string; user: string };
}) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} onSubmit={(event) => event.preventDefault()}>
      <input type="hidden" name="targetUserId" value={row.id} />
      <select
        name="role"
        defaultValue={row.role === 'admin' ? 'admin' : 'user'}
        className="k-input w-auto py-1 text-xs"
        onChange={() => {
          if (formRef.current) onChange(formRef.current);
        }}
      >
        <option value="user">{labels.user}</option>
        <option value="admin">{labels.admin}</option>
      </select>
    </form>
  );
}
