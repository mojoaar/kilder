import { vi } from 'vitest';

// Minimal next/headers stand-in for tests; individual tests override via vi.mocked.
export const headers = vi.fn(async () => new Headers());
export const cookies = vi.fn(async () => ({
  get: () => undefined,
  set: () => {},
  delete: () => {},
}));
