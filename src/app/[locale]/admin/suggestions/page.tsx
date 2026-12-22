import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AdminNav } from '@/components/admin/admin-nav';
import { SuggestionReviewRow } from '@/components/admin/suggestion-review-row';
import { formatDateTime } from '@/lib/datetime';
import { buildPageMetadata } from '@/lib/seo';
import { requireAdmin } from '@/server/auth/guard';
import { listSuggestionsForAdmin } from '@/server/suggestions/service';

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
            <li key={row.id}>
              <SuggestionReviewRow suggestion={row} createdLabel={formatDateTime(row.createdAt)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
