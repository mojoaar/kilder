'use client';

import { useEffect, useState } from 'react';

export function CopyButton({
  text,
  copyLabel,
  copiedLabel,
}: {
  text: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      className="rounded border border-border px-2 py-0.5 font-mono text-[11px] text-muted hover:text-accent"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
        } catch {
          // clipboard unavailable (insecure context); leave the label unchanged
        }
      }}
    >
      {copied ? copiedLabel : copyLabel}
    </button>
  );
}
