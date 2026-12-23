import { afterEach, describe, expect, it, vi } from 'vitest';

// The store is a module-level singleton; reload the module between tests so
// each test starts from a fresh `enabled = true` and empty listener set.
async function loadStore() {
  vi.resetModules();
  return await import('./use-seasonal-effects');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('seasonalPreferenceStore', () => {
  it('defaults to enabled when storage is unreadable', async () => {
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => {
        throw new Error('denied');
      }),
      setItem: vi.fn(() => {
        throw new Error('denied');
      }),
    });
    const { seasonalPreferenceStore } = await loadStore();
    expect(seasonalPreferenceStore.getSnapshot()).toBe(true);
  });

  it('reads an existing opt-out from storage', async () => {
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => 'off'),
      setItem: vi.fn(),
    });
    const { seasonalPreferenceStore } = await loadStore();
    expect(seasonalPreferenceStore.getSnapshot()).toBe(false);
  });

  it('keeps false in memory after opt-out when storage throws and notifies both subscribers', async () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new Error('denied');
      }),
      setItem: vi.fn(() => {
        throw new Error('denied');
      }),
    };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });

    const { seasonalPreferenceStore } = await loadStore();

    const first = vi.fn();
    const second = vi.fn();
    const un1 = seasonalPreferenceStore.subscribe(first);
    const un2 = seasonalPreferenceStore.subscribe(second);

    seasonalPreferenceStore.setEnabled(false);

    // Memory fallback retains the choice even though setItem threw.
    expect(seasonalPreferenceStore.getSnapshot()).toBe(false);
    expect(storage.setItem).toHaveBeenCalledWith('seasonal-effects', 'off');

    // Every current subscriber, including the second, was notified once.
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    // Unsubscribing does not corrupt the retained value.
    un1();
    un2();
    expect(seasonalPreferenceStore.getSnapshot()).toBe(false);
  });

  it('propagates a cross-tab storage change to subscribers', async () => {
    let stored = 'on';
    const holder: { fn?: (e: unknown) => void } = {};
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => stored),
      setItem: vi.fn((k: string, v: string) => {
        stored = v;
      }),
    });
    vi.stubGlobal('window', {
      addEventListener: vi.fn((type: string, fn: (e: unknown) => void) => {
        if (type === 'storage') holder.fn = fn;
      }),
      removeEventListener: vi.fn(),
    });

    const { seasonalPreferenceStore } = await loadStore();
    const listener = vi.fn();
    seasonalPreferenceStore.subscribe(listener);
    expect(seasonalPreferenceStore.getSnapshot()).toBe(true);

    // Another tab opted out.
    stored = 'off';
    holder.fn?.({});

    expect(seasonalPreferenceStore.getSnapshot()).toBe(false);
    expect(listener).toHaveBeenCalled();
  });
});
