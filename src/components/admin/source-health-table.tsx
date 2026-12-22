import { getTranslations } from 'next-intl/server';
import {
  deleteSourceAction,
  queueAllSourcesAction,
  runSourceAction,
  setAllSourcesEnabledAction,
  setSourceEnabledAction,
  updateSourceAction,
} from '@/app/[locale]/admin/actions';
import { formatDateTime } from '@/lib/datetime';
import type { SourceHealthView } from '@/server/sources/health';

const pill: Record<SourceHealthView['status'], string> = {
  ok: 'border-success text-success',
  failing: 'border-danger text-danger',
  stale: 'border-warning text-warning',
  pending: 'border-border text-muted',
};

const statusKey = {
  ok: 'statusOk',
  failing: 'statusFailing',
  stale: 'statusStale',
  pending: 'statusPending',
} as const;

export async function SourceHealthTable({ sources }: { sources: SourceHealthView[] }) {
  const t = await getTranslations('admin.health');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-end gap-2">
        <form
          action={async () => {
            'use server';
            await queueAllSourcesAction();
          }}
        >
          <button type="submit" className="k-btn-ghost px-2 py-1 text-xs">
            {t('queueAll')}
          </button>
        </form>
        {(['true', 'false'] as const).map((value) => (
          <form
            key={value}
            action={async (formData) => {
              'use server';
              await setAllSourcesEnabledAction(formData);
            }}
          >
            <input type="hidden" name="enabled" value={value} />
            <button type="submit" className="k-btn-ghost px-2 py-1 text-xs">
              {value === 'true' ? t('enableAll') : t('disableAll')}
            </button>
          </form>
        ))}
      </div>
      <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="font-mono text-xs uppercase text-muted">
          <tr>
            <th className="py-2 pr-3">{t('source')}</th>
            <th className="py-2 pr-3">{t('status')}</th>
            <th className="py-2 pr-3">{t('lastOk')}</th>
            <th className="py-2 pr-3">{t('lastError')}</th>
            <th className="py-2 pr-3 text-right">{t('failures')}</th>
            <th className="py-2 pr-3 text-right">{t('items')}</th>
            <th className="py-2 pr-3">{t('retention')}</th>
            <th className="py-2">{t('actions')}</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((source) => (
            <tr key={source.id} className="border-t border-border align-top">
              <td className="py-2 pr-3">
                <a href={source.homeUrl ?? source.url} target="_blank" rel="noopener noreferrer" className="font-mono font-bold hover:text-accent">
                  {source.name}
                </a>
                {source.kind === 'rss' ? (
                  <span className="ml-2 rounded border border-border px-1.5 py-0.5 text-xs text-muted">RSS</span>
                ) : null}
                {!source.enabled ? (
                  <span className="ml-2 rounded border border-border px-1.5 py-0.5 text-xs text-muted">
                    {t('disabled')}
                  </span>
                ) : null}
              </td>
              <td className="py-2 pr-3">
                <span className={`rounded border px-1.5 py-0.5 text-xs ${pill[source.status]}`}>
                  {t(statusKey[source.status])}
                </span>
              </td>
              <td className="py-2 pr-3 text-xs text-muted">
                {source.lastOkAt
                  ? formatDateTime(source.lastOkAt)
                  : t('never')}
              </td>
              <td className="max-w-xs py-2 pr-3 text-xs text-danger break-words">{source.lastError ?? '-'}</td>
              <td className="py-2 pr-3 text-right font-mono">{source.consecutiveFailures}</td>
              <td className="py-2 pr-3 text-right font-mono">{source.itemCount}</td>
              <td className="py-2 pr-3">
                <form
                  action={async (formData) => {
                    'use server';
                    await updateSourceAction(formData);
                  }}
                  className="flex flex-wrap items-center gap-1"
                >
                  <input type="hidden" name="sourceId" value={source.id} />
                  <input
                    name="retentionDays"
                    type="number"
                    min={1}
                    max={365}
                    defaultValue={source.retentionDays ?? ''}
                    placeholder={t('daysPlaceholder')}
                    aria-label={t('retentionDays')}
                    className="k-input w-16 py-1 text-xs"
                  />
                  <input
                    name="retentionMaxItems"
                    type="number"
                    min={1}
                    max={1000}
                    defaultValue={source.retentionMaxItems ?? ''}
                    placeholder={t('itemsPlaceholder')}
                    aria-label={t('retentionMaxItems')}
                    className="k-input w-16 py-1 text-xs"
                  />
                  <button type="submit" className="k-btn-ghost px-2 py-1 text-xs">
                    {t('saveRetention')}
                  </button>
                </form>
                {source.kind === 'rss' ? (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-muted hover:text-text">{t('edit')}</summary>
                    <form
                      action={async (formData) => {
                        'use server';
                        await updateSourceAction(formData);
                      }}
                      className="mt-1 flex flex-wrap items-center gap-1"
                    >
                      <input type="hidden" name="sourceId" value={source.id} />
                      <input name="name" defaultValue={source.name} aria-label={t('name')} className="k-input w-28 py-1 text-xs" />
                      <input name="url" defaultValue={source.url} aria-label={t('feedUrl')} className="k-input w-40 py-1 text-xs" />
                      <input name="homeUrl" defaultValue={source.homeUrl ?? ''} aria-label={t('homeUrl')} className="k-input w-36 py-1 text-xs" />
                      <button type="submit" className="k-btn-ghost px-2 py-1 text-xs">
                        {t('save')}
                      </button>
                    </form>
                  </details>
                ) : null}
              </td>
              <td className="py-2">
                <div className="flex flex-wrap gap-1.5">
                  <form
                    action={async (formData) => {
                      'use server';
                      await runSourceAction(formData);
                    }}
                  >
                    <input type="hidden" name="sourceId" value={source.id} />
                    <button type="submit" className="k-btn-ghost px-2 py-1 text-xs">
                      {t('runNow')}
                    </button>
                  </form>
                  <form
                    action={async (formData) => {
                      'use server';
                      await setSourceEnabledAction(formData);
                    }}
                  >
                    <input type="hidden" name="sourceId" value={source.id} />
                    <input type="hidden" name="enabled" value={source.enabled ? 'false' : 'true'} />
                    <button type="submit" className="k-btn-ghost px-2 py-1 text-xs">
                      {source.enabled ? t('disable') : t('enable')}
                    </button>
                  </form>
                  {source.kind === 'rss' ? (
                    <form
                      action={async (formData) => {
                        'use server';
                        await deleteSourceAction(formData);
                      }}
                    >
                      <input type="hidden" name="sourceId" value={source.id} />
                      <button type="submit" className="k-btn-ghost px-2 py-1 text-xs text-danger">
                        {t('delete')}
                      </button>
                    </form>
                  ) : null}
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
