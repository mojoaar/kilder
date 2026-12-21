import { getTranslations } from 'next-intl/server';
import { runSourceAction, setSourceEnabledAction, setSourceTagsAction } from '@/app/[locale]/admin/actions';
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
            <th className="py-2">{t('actions')}</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((source) => (
            <tr key={source.id} className="border-t border-border align-top">
              <td className="py-2 pr-3">
                <span className="font-mono font-bold">{source.name}</span>
                {!source.enabled ? (
                  <span className="ml-2 rounded border border-border px-1.5 py-0.5 text-xs text-muted">
                    {t('disabled')}
                  </span>
                ) : null}
                <form
                  action={async (formData) => {
                    'use server';
                    await setSourceTagsAction(formData);
                  }}
                  className="mt-1 flex items-center gap-1"
                >
                  <input type="hidden" name="sourceId" value={source.id} />
                  <label className="flex items-center gap-1 text-xs text-muted">
                    <span>{t('tags')}</span>
                    <input
                      name="tags"
                      defaultValue={source.tags.join(', ')}
                      placeholder={t('tagsPlaceholder')}
                      className="k-input w-28 py-0.5 text-xs"
                    />
                  </label>
                  <button type="submit" className="k-btn-ghost px-2 py-0.5 text-xs">
                    {t('saveTags')}
                  </button>
                </form>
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
              <td className="max-w-xs py-2 pr-3 text-xs text-danger break-words">{source.lastError ?? '—'}</td>
              <td className="py-2 pr-3 text-right font-mono">{source.consecutiveFailures}</td>
              <td className="py-2 pr-3 text-right font-mono">{source.itemCount}</td>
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
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
