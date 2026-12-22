const RESULT = JSON.stringify(
  {
    data: [
      {
        sourceKey: 'dr',
        title: 'Harbour plan approved after long debate',
        publishedAt: '2026-12-22T09:15:00.000Z',
        tags: ['denmark', 'news'],
        url: 'https://www.dr.dk/nyheder/...',
      },
    ],
    page: { hasMore: true, total: 42 },
  },
  null,
  2,
);

export function AgentDemo() {
  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-lg border border-border bg-surface-2 font-mono text-xs shadow-2xl shadow-black/10"
    >
      <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-[11px] text-muted">
        <span className="h-2.5 w-2.5 rounded-full bg-danger/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-success/70" />
        <span className="ml-2">mcp · kilder</span>
      </div>
      <div className="space-y-2 p-3 leading-relaxed sm:p-4">
        <p className="text-muted">
          <span className="text-accent">→</span> list_items {'{'} source: <span className="text-success">&quot;dr&quot;</span>, limit: 5 {'}'}
        </p>
        <pre className="overflow-x-auto whitespace-pre-wrap text-[11px] text-text/90 sm:text-xs">{RESULT}</pre>
        <p className="text-muted">
          <span className="text-accent">✓</span> 1 item · more available with cursor
        </p>
      </div>
    </div>
  );
}
