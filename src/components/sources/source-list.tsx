import { getTranslations } from 'next-intl/server';
import {
  setSubscriptionPushAction,
  subscribeAction,
  unsubscribeAction,
} from '@/app/[locale]/sources/actions';
import type { Source } from '@/server/db/schema';
import { isSourceStale } from '@/server/sources/health';
import type { SubscriptionView } from '@/server/subscriptions/service';
import { SourceModeSelect } from './source-mode-select';
import { SourceTagsInput } from './source-tags-input';

type Props = {
  sources: Source[];
  subscriptions: SubscriptionView[];
  intervalMinutes: number;
};

export async function SourceList({ sources, subscriptions, intervalMinutes }: Props) {
  const t = await getTranslations('sources');
  const now = new Date();
  const bySource = new Map(subscriptions.map((sub) => [sub.sourceId, sub]));

  return (
    <ul className="space-y-3">
      {sources.map((source) => {
        const sub = bySource.get(source.id);
        const stale = source.enabled && isSourceStale(source, intervalMinutes, now);
        const failing = source.enabled && source.consecutiveFailures > 0;
        return (
          <li
            key={source.id}
            className="k-card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-mono text-base font-bold">{source.name}</h2>
                {!source.enabled ? (
                  <span className="rounded border border-border px-1.5 py-0.5 text-xs text-muted">
                    {t('disabled')}
                  </span>
                ) : null}
                {failing ? (
                  <span className="rounded border border-danger px-1.5 py-0.5 text-xs text-danger">
                    {t('failing')}
                  </span>
                ) : null}
                {stale ? (
                  <span className="rounded border border-warning px-1.5 py-0.5 text-xs text-warning">
                    {t('stale')}
                  </span>
                ) : null}
              </div>
              <a
                href={source.homeUrl ?? source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted hover:text-accent"
              >
                {t('visit')} ↗
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sub ? (
                <>
                  <SourceTagsInput sourceId={source.id} tags={sub.tags} />
                  <SourceModeSelect sourceId={source.id} displayMode={sub.displayMode} />
                  <form action={setSubscriptionPushAction}>
                    <input type="hidden" name="sourceId" value={source.id} />
                    <input type="hidden" name="pushEnabled" value={sub.pushEnabled ? 'false' : 'true'} />
                    <button
                      type="submit"
                      aria-pressed={!sub.pushEnabled}
                      className={`rounded border px-2.5 py-1.5 font-mono text-xs ${
                        sub.pushEnabled
                          ? 'border-border text-muted hover:border-accent hover:text-text'
                          : 'border-warning/60 text-warning hover:border-warning'
                      }`}
                    >
                      {sub.pushEnabled ? t('pushOn') : t('pushMuted')}
                    </button>
                  </form>
                  <form action={unsubscribeAction}>
                    <input type="hidden" name="sourceId" value={source.id} />
                    <button type="submit" className="k-btn-ghost px-3 py-1.5 text-xs">
                      {t('unsubscribe')}
                    </button>
                  </form>
                </>
              ) : source.enabled ? (
                <form action={subscribeAction} className="flex items-center gap-2">
                  <input type="hidden" name="sourceId" value={source.id} />
                  <label className="flex items-center gap-1 text-xs text-muted">
                    <span>{t('tags')}</span>
                    <input
                      name="tags"
                      placeholder={t('tagsPlaceholder')}
                      className="k-input w-32 py-1 text-xs"
                    />
                  </label>
                  <button type="submit" className="k-btn px-3 py-1.5 text-xs">
                    {t('subscribe')}
                  </button>
                </form>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
