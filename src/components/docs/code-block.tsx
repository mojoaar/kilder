export function CodeBlock({ code, label }: { code: string; label?: string }) {
  return (
    <div className="overflow-hidden rounded border border-border bg-surface-2">
      {label ? (
        <div className="border-b border-border px-3 py-1.5 font-mono text-xs text-muted">{label}</div>
      ) : null}
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}
