import { describe, expect, it } from 'vitest';
import { filterSources } from './source-filter';

describe('filterSources', () => {
  const sources = [
    { id: '1', key: 'dr', name: 'DR' },
    { id: '2', key: 'tv2', name: 'TV2' },
    { id: '3', key: 'guardian', name: 'The Guardian (Europe)' },
  ];
  it('filters by query on name and key and by subscription', () => {
    const subscribed = new Set(['2']);
    expect(filterSources(sources, subscribed, { query: 'guard' }, (s) => s.id).map((s) => s.key)).toEqual(['guardian']);
    expect(filterSources(sources, subscribed, { query: 'tv2' }, (s) => s.id).map((s) => s.key)).toEqual(['tv2']);
    expect(filterSources(sources, subscribed, { subscribedOnly: true }, (s) => s.id).map((s) => s.key)).toEqual(['tv2']);
    expect(filterSources(sources, subscribed, {}, (s) => s.id)).toHaveLength(3);
  });
});
