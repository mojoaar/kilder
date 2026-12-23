'use client';

import { useState, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';

type Props = {
  toggleLabel: string;
  activeCount: number;
  clearHref?: { pathname: '/'; query: Record<string, string> } | null;
  clearLabel: string;
  children: ReactNode;
};

export function FilterRail({ toggleLabel, activeCount, clearHref, clearLabel, children }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <aside className="min-w-0 space-y-3 lg:sticky lg:top-4">
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="k-btn k-btn-ghost inline-flex items-center gap-2 px-3 py-1.5 font-mono text-xs"
        >
          <span>{toggleLabel}</span>
          {activeCount > 0 ? (
            <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[11px] text-accent">
              {activeCount}
            </span>
          ) : null}
        </button>
        {clearHref ? (
          <Link href={clearHref} className="font-mono text-xs text-muted hover:text-text">
            {clearLabel}
          </Link>
        ) : null}
      </div>
      <div className={`${open ? 'block' : 'hidden'} k-card min-w-0 space-y-5 overflow-hidden p-4 lg:block`}>
        {children}
        {clearHref ? (
          <div className="hidden border-t border-border pt-3 lg:block">
            <Link href={clearHref} className="font-mono text-xs text-muted hover:text-text">
              {clearLabel}
            </Link>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
