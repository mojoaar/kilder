import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AdminNav } from '@/components/admin/admin-nav';
import { reviewSuggestionAction } from '@/app/[locale]/admin/actions';
import { requireAdmin } from '@/server/auth/guard';
import { listSuggestionsForAdmin } from '@/server/suggestions/service';
import { buildPageMetadata } from '@/lib/seo';
import { formatDateTime } from '@/lib/datetime';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'admin.suggestions' });
  return buildPageMetadata({ locale, path: '/admin/suggestions', title: t('title'), description: t('lead'), private: true });
}

export const dynamic = 'force-dynamic';

export default async function AdminSuggestionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireAdmin();
  const t = await getTranslations('admin.suggestions');
  const tn = await getTranslations('admin');
  const rows = await listSuggestionsForAdmin();

  return (
    <section className="space-y-6">
      <header>
        <p className="k-eyebrow">{"// "}{tn('eyebrow')}</p>
        <h1 className="mt-2 font-mono text-2xl font-bold sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">{t('lead')}</p>
        <div className="mt-3">
          <AdminNav />
        </div>
      </header>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{t('empty')}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={row.id} className="k-card space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <h2 className="font-mono text-base font-bold">{row.name}</h2>
                  <a href={row.url} target="_blank" rel="noopener noreferrer" className="block text-xs text-accent break-all hover:underline">
                    {row.url}
                  </a>
                  <p className="text-xs text-muted">
                    {row.userName} · {row.userEmail} · {formatDateTime(row.createdAt)}
                  </p>
                </div>
                <span
                  className={`rounded border px-1.5 py-0.5 text-xs ${
                    row.status === 'pending'
                      ? 'border-warning text-warning'
                      : row.status === 'done'
                        ? 'border-success text-success'
                        : 'border-danger text-danger'
                  }`}
                >
                  {t(`status_${row.status}` as 'status_pending')}
                </span>
              </div>
              {row.note ? <p className="text-sm text-muted whitespace-pre-wrap">{row.note}</p> : null}
              {row.status === 'pending' ? (
                <form action={reviewSuggestionAction} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
                  <input type="hidden" name="id" value={row.id} />
                  <label className="block text-xs">
                    <span className="text-muted">{t('status')}</span>
                    <select name="status" defaultValue="done" className="k-input mt-1 w-auto py-1 text-xs">
                      <option value="done">{t('status_done')}</option>
                      <option value="denied">{t('status_denied')}</option>
                    </select>
                  </label>
                  <label className="block min-w-48 flex-1 text-xs">
                    <span className="text-muted">{t('adminNote')}</span>
                    <input name="adminNote" defaultValue={row.adminNote ?? ''} maxLength={500} className="k-input mt-1 w-full py-1 text-xs" />
                  </label>
                  <button type="submit" className="k-btn px-3 py-1.5 text-xs">{t('save')}</button>
                </form>
              ) : row.adminNote ? (
                <p className="border-t border-border pt-3 text-xs text-muted">{t('adminNote')}: {row.adminNote}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
