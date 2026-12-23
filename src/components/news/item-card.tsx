'use client';

import { useState, useTransition } from 'react';
import { toggleItemStateAction } from '@/app/[locale]/item-actions';
import { formatDateTime, toIsoDate } from '@/lib/datetime';
import type { ItemView } from '@/server/items/service';
import type { ColumnCount } from '@/lib/layout';
import { HighlightedText } from './highlight';
import { ItemStateButtons } from './item-state-buttons';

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
  const [synced, setSynced] = useState({ saved: item.saved, read: item.read });
  if (synced.saved !== item.saved || synced.read !== item.read) {
    setSynced({ saved: item.saved, read: item.read });
    setSaved(item.saved);
    setRead(item.read);
  }
  const [pending, startTransition] = useTransition();

  function handleStateChange(patch: { saved?: boolean; read?: boolean }) {
    const prevSaved = saved;
    const prevRead = read;
    setSaved(patch.saved ?? prevSaved);
    setRead(patch.read ?? prevRead);
    startTransition(async () => {
      const res = await toggleItemStateAction({ itemId: item.id, ...patch });
      if ('error' in res) {
        setSaved(prevSaved);
        setRead(prevRead);
      } else {
        setSaved(res.saved);
        setRead(res.read);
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
