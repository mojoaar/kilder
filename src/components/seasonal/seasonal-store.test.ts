import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function loadStore() {
  vi.resetModules();
  return await import('./seasonal-store');
}

describe('seasonalEffectStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
  });

  it('recomputes on first subscribe, schedules one timeout, and clears it on unsubscribe', async () => {
    vi.setSystemTime(new Date(2026, 11, 30, 12, 0, 0));
    const { seasonalEffectStore } = await loadStore();
    expect(seasonalEffectStore.getSnapshot()).toBeNull();

    const un = seasonalEffectStore.subscribe(() => {});
    expect(seasonalEffectStore.getSnapshot()).toBe('snow');
    expect(vi.getTimerCount()).toBe(1);

    un();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('transitions snow -> fireworks at the Dec 31 boundary and reschedules', async () => {
    vi.setSystemTime(new Date(2026, 11, 30, 23, 59, 0));
    const { seasonalEffectStore } = await loadStore();
    const listener = vi.fn();
    seasonalEffectStore.subscribe(listener);
    expect(seasonalEffectStore.getSnapshot()).toBe('snow');

    vi.advanceTimersByTime(60_000);
    expect(seasonalEffectStore.getSnapshot()).toBe('fireworks');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('transitions fireworks -> null at the Jan 1 boundary', async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 0));
    const { seasonalEffectStore } = await loadStore();
    const un = seasonalEffectStore.subscribe(() => {});
    expect(seasonalEffectStore.getSnapshot()).toBe('fireworks');

    vi.advanceTimersByTime(60_000);
    expect(seasonalEffectStore.getSnapshot()).toBeNull();
    expect(vi.getTimerCount()).toBe(1); // next Dec 1 boundary

    un();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps a single shared snapshot for multiple subscribers', async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 8, 0, 0));
    const { seasonalEffectStore } = await loadStore();
    const a = vi.fn();
    const b = vi.fn();
    const unA = seasonalEffectStore.subscribe(a);
    const unB = seasonalEffectStore.subscribe(b);

    expect(seasonalEffectStore.getSnapshot()).toBe('snow');
    // Only one boundary timer even with two subscribers.
    expect(vi.getTimerCount()).toBe(1);

    unA();
    unB();
    expect(vi.getTimerCount()).toBe(0);
  });
});
