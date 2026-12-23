import { asc } from 'drizzle-orm';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AdminNav } from '@/components/admin/admin-nav';
import { UsersTable, type AdminUserRow } from '@/components/admin/users-table';
import { CreateUserForm } from '@/components/admin/create-user-form';
import { requireAdmin } from '@/server/auth/guard';
import { db } from '@/server/db';
import { user } from '@/server/db/auth-schema';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'admin.users' });
  return buildPageMetadata({ locale, path: '/admin/users', title: t('title'), description: t('lead'), private: true });
}

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireAdmin();
  const t = await getTranslations('admin');
  const tu = await getTranslations('admin.users');
  const users = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      twoFactorEnabled: user.twoFactorEnabled,
      emailVerified: user.emailVerified,
      banned: user.banned,
    })
    .from(user)
    .orderBy(asc(user.createdAt));
  const userRows: AdminUserRow[] = users.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    image: row.image ?? null,
    role: row.role === 'admin' ? 'admin' : 'user',
    twoFactorEnabled: Boolean(row.twoFactorEnabled),
    emailVerified: Boolean(row.emailVerified),
    banned: Boolean(row.banned),
  }));

  return (
    <section className="space-y-6">
      <header className="space-y-3">
        <p className="k-eyebrow">{"// "}{t('eyebrow')}</p>
        <h1 className="font-mono text-2xl font-bold sm:text-3xl">{tu('title')}</h1>
        <p className="max-w-prose text-sm text-muted">{tu('lead')}</p>
        <AdminNav />
      </header>
      <article className="k-card space-y-3">
        <header>
          <h2 className="font-mono text-base font-bold">{tu('createTitle')}</h2>
          <p className="mt-1 max-w-prose text-sm text-muted">{tu('createLead')}</p>
        </header>
        <CreateUserForm />
      </article>
      <article className="k-card space-y-3">
        <UsersTable users={userRows} />
      </article>
    </section>
  );
}
