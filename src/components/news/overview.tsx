import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { ItemView } from '@/server/items/service';
import type { SubscriptionView } from '@/server/subscriptions/service';
import { ItemCard } from './item-card';

type Props = {
  items: ItemView[];
  subscriptions: SubscriptionView[];
  activeSource?: string;
};

function chipClass(active: boolean): string {
  return active
    ? 'rounded-full border border-accent px-3 py-1 font-mono text-xs text-accent'
    : 'rounded-full border border-border px-3 py-1 font-mono text-xs text-muted hover:text-text';
}

export async function Overview({ items, subscriptions, activeSource }: Props) {
  const t = await getTranslations('overview');

  if (subscriptions.length === 0) {
    return (
      <div className="k-card space-y-3">
        <h2 className="font-mono text-base font-bold">{t('emptyTitle')}</h2>
        <p className="max-w-prose text-sm text-muted">{t('emptyNoSubs')}</p>
        <Link href="/sources" className="k-btn inline-block text-sm">
          {t('pickSources')}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-2" aria-label={t('title')}>
        <Link href="/" className={chipClass(!activeSource)}>
          {t('all')}
        </Link>
        {subscriptions.map((sub) => (
          <Link
            key={sub.sourceId}
            href={{ pathname: '/', query: { source: sub.sourceKey } }}
            className={chipClass(activeSource === sub.sourceKey)}
          >
            {sub.sourceName}
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <p className="text-sm text-muted">{t('emptyNoItems')}</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((item) => (
            <ItemCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
