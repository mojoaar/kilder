import { getTranslations } from 'next-intl/server';
import { Search } from 'lucide-react';

const ITEMS = ['one', 'two', 'three', 'four'] as const;

export async function OverviewDemo() {
  const t = await getTranslations('landing.demo');
  return (
    <div
      aria-hidden="true"
      className="k-card relative overflow-hidden p-3 shadow-2xl shadow-black/10 sm:p-4"
    >
      <div className="mb-3 flex items-center gap-2 border-b border-border pb-3">
        <span className="h-2.5 w-2.5 rounded-full bg-danger/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-success/70" />
        <span className="ml-2 font-mono text-[11px] text-muted">~/kilder</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="k-input flex items-center gap-2 py-1.5 text-xs text-muted">
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span>{t('searchPlaceholder')}</span>
        </div>
        <span className="k-btn px-2.5 py-1.5 text-[11px]">{t('search')}</span>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-[10px]">
        <span className="rounded border border-accent px-1.5 py-0.5 text-accent">{t('all')}</span>
        <span className="rounded border border-border px-1.5 py-0.5 text-muted">DR</span>
        <span className="rounded border border-border px-1.5 py-0.5 text-muted">TV2</span>
        <span className="rounded border border-border px-1.5 py-0.5 text-muted">#denmark</span>
        <span className="rounded border border-border px-1.5 py-0.5 text-muted">#world</span>
      </div>
      <div className="mt-3 space-y-2">
        {ITEMS.map((key, index) => (
          <div key={key} className="flex gap-2.5 rounded border border-border bg-surface-2 p-2">
            <div className="flex h-14 w-16 shrink-0 items-center justify-center rounded bg-accent/10 font-mono text-[10px] font-bold tracking-wide text-accent uppercase">
              {t(`items.${key}.source`)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 font-mono text-[10px] text-muted">
                <span className="uppercase tracking-wide text-accent">{t(`items.${key}.source`)}</span>
                <span>·</span>
                <span>{t(`items.${key}.time`)}</span>
                {index === 0 ? (
                  <span className="ml-auto rounded border border-accent/40 px-1 text-[9px] text-accent">
                    {t('new')}
                  </span>
                ) : null}
              </div>
              <div className="mt-0.5 font-mono text-xs leading-snug font-bold">
                {t(`items.${key}.title`)}
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted">
                {t(`items.${key}.teaser`)}
              </p>
              <div className="mt-1 font-mono text-[9px] text-muted">
                #{t(`items.${key}.tag`)}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
