type FilterableSource = { key: string; name: string };

/** Filters the source list by free text (name/key) and optionally to subscribed sources only. */
export function filterSources<T extends FilterableSource>(
  sources: T[],
  subscribedIds: Set<string>,
  opts: { query?: string; subscribedOnly?: boolean },
  getId: (source: T) => string,
): T[] {
  const query = opts.query?.trim().toLowerCase();
  return sources.filter((source) => {
    if (opts.subscribedOnly && !subscribedIds.has(getId(source))) return false;
    if (!query) return true;
    return source.name.toLowerCase().includes(query) || source.key.toLowerCase().includes(query);
  });
}
