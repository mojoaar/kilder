'use client';

import { useEffect, useRef, useState } from 'react';
import { toggleItemStateAction } from '@/app/[locale]/item-actions';
import { formatDateTime, toIsoDate } from '@/lib/datetime';
import type { ItemView } from '@/server/items/service';
import type { ColumnCount } from '@/lib/layout';
import { HighlightedText } from './highlight';
import { ItemStateButtons } from './item-state-buttons';

type StatePatch = { saved?: boolean; read?: boolean };
type AckState = { saved: boolean; read: boolean };

export function ItemCard({
  item,
  showTags = true,
  query,
  cols = 1,
}: {
  item: ItemView;
  showTags?: boolean;
  query?: string;
  cols?: ColumnCount;
}) {
  const when = new Date(item.publishedAt ?? item.firstSeenAt);
  const [broken, setBroken] = useState(false);
  const [saved, setSaved] = useState(item.saved);
  const [read, setRead] = useState(item.read);
  const [pending, setPending] = useState(false);

  // Last server-acknowledged {saved,read}, advanced only by action results (and by a
  // genuinely-new server prop snapshot accepted below). Rollback restores this.
  const acknowledgedRef = useRef<AckState>({ saved: item.saved, read: item.read });
  // Last raw server prop snapshot handled. This is a watermark for detecting a genuinely
  // new prop snapshot — it must NOT advance on action success, or a late stale RSC
  // payload would compare as "new" and clobber acknowledged/displayed state.
  const lastPropRef = useRef<AckState>({ saved: item.saved, read: item.read });
  // Serial per-card operation chain: each op runs only after the previous settles,
  // even when the previous one rejects.
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  // Monotonic operation id: only the newest op may write client state on completion.
  const opIdRef = useRef(0);
  const pendingCountRef = useRef(0);

  // Rebase displayed state onto server props only when no operation is queued, so a
  // stale RSC prop arrival cannot overwrite optimistic state. A prop snapshot is applied
  // only when it differs from the last handled snapshot; once idle, a genuinely newer
  // server result still synchronizes normally and becomes the acknowledged baseline.
  useEffect(() => {
    if (pendingCountRef.current !== 0) return;
    if (lastPropRef.current.saved === item.saved && lastPropRef.current.read === item.read) return;
    lastPropRef.current = { saved: item.saved, read: item.read };
    acknowledgedRef.current = { saved: item.saved, read: item.read };
    setSaved(item.saved);
    setRead(item.read);
  }, [item]);

  function handleStateChange(patch: StatePatch) {
    // Optimistic update from the current render's displayed state.
    setSaved(patch.saved ?? saved);
    setRead(patch.read ?? read);

    const opId = ++opIdRef.current;
    pendingCountRef.current += 1;
    setPending(true);

    const run = async () => {
      let res: Awaited<ReturnType<typeof toggleItemStateAction>>;
      try {
        res = await toggleItemStateAction({ itemId: item.id, ...patch });
      } catch {
        // Thrown/rejected action: roll back to the last acknowledged state, but only
        // if this is still the newest op so a later optimistic op is never clobbered.
        if (opId === opIdRef.current) {
          setSaved(acknowledgedRef.current.saved);
          setRead(acknowledgedRef.current.read);
        }
        return;
      }
      if ('error' in res) {
        if (opId === opIdRef.current) {
          setSaved(acknowledgedRef.current.saved);
          setRead(acknowledgedRef.current.read);
        }
        return;
      }
      acknowledgedRef.current = { saved: res.saved, read: res.read };
      if (opId === opIdRef.current) {
        setSaved(res.saved);
        setRead(res.read);
      }
    };

    queueRef.current = queueRef.current.then(run, run).finally(() => {
      pendingCountRef.current -= 1;
      if (pendingCountRef.current <= 0) {
        pendingCountRef.current = 0;
        setPending(false);
      }
    });
  }

  const grid = cols > 1;
  const mutedClass = read ? ' opacity-70' : '';

  return (
    <article
      className={
        grid
          ? `k-card flex flex-col overflow-hidden p-0${mutedClass}`
          : `k-card flex flex-col gap-3 sm:flex-row sm:gap-4${mutedClass}`
      }
    >
      {grid ? (
        item.imageUrl && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setBroken(true)}
            className="aspect-video w-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex aspect-video w-full items-center justify-center border-b border-border bg-surface-2 px-2 text-center font-mono text-[11px] leading-tight font-bold tracking-wide text-muted uppercase"
          >
            <span className="line-clamp-2">{item.sourceName}</span>
          </div>
        )
      ) : item.imageUrl && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className="h-40 w-full rounded object-cover sm:h-24 sm:w-36 sm:shrink-0"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-40 w-full items-center justify-center rounded border border-border bg-surface-2 px-2 text-center font-mono text-[11px] leading-tight font-bold tracking-wide text-muted uppercase sm:h-24 sm:w-36 sm:shrink-0"
        >
          <span className="line-clamp-2">{item.sourceName}</span>
        </div>
      )}
      <div className={grid ? 'flex min-w-0 flex-1 flex-col space-y-1 p-4' : 'flex min-w-0 flex-1 flex-col space-y-1'}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="font-mono uppercase tracking-wide text-accent">{item.sourceName}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={toIsoDate(when)} title={toIsoDate(when)} suppressHydrationWarning>
            {formatDateTime(when)}
          </time>
          <span className="ml-auto">
            <ItemStateButtons
              saved={saved}
              read={read}
              pending={pending}
              onToggle={handleStateChange}
            />
          </span>
        </div>
        <h2 className="font-mono text-base leading-snug font-bold">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              if (!read) handleStateChange({ read: true });
            }}
            onAuxClick={(e) => {
              if (e.button === 1 && !read) handleStateChange({ read: true });
            }}
            className="hover:text-accent"
          >
            <HighlightedText text={item.title} query={query} />
          </a>
        </h2>
        {item.displayMode === 'teaser' && item.teaser ? (
          <p className="text-sm text-muted">
            <HighlightedText text={item.teaser} query={query} />
          </p>
        ) : null}
        {showTags && item.tags.length > 0 ? (
          <div className="mt-auto flex flex-wrap justify-end gap-1.5 pt-2 font-mono text-[11px] text-muted">
            {item.tags.map((tag) => (
              <span key={tag}>#{tag}</span>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}
