import { getTranslations } from 'next-intl/server';
import { highlightCode } from '@/lib/highlight';
import { CopyButton } from './copy-button';

export async function CodeBlock({
  code,
  language,
  label,
}: {
  code: string;
  language?: string;
  label?: string;
}) {
  const html = await highlightCode(code, language);
  const t = await getTranslations('docs.code');
  return (
    <div className="overflow-hidden rounded border border-border bg-surface-2">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <span className="font-mono text-xs text-muted">{label ?? language ?? 'text'}</span>
        <CopyButton text={code} copyLabel={t('copy')} copiedLabel={t('copied')} />
      </div>
      {html ? (
        <div
          className="k-code overflow-x-auto p-3 font-mono text-xs leading-relaxed"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
