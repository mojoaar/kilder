import { describe, expect, it } from 'vitest';
import { ALL_ROUTES } from '@/server/api/routes';
import { API_EXAMPLES, ERROR_EXAMPLE, QUICK_START } from './api-examples';

describe('API examples', () => {
  it('covers every documented route', () => {
    for (const route of ALL_ROUTES) {
      const key = `${route.metadata.method} ${route.metadata.path.replace(/\[([^\]]+)\]/g, '{$1}')}`;
      expect(API_EXAMPLES[key], `missing example for ${key}`).toBeDefined();
    }
  });

  it('has valid JSON responses and no raw HTML', () => {
    for (const [key, example] of Object.entries(API_EXAMPLES)) {
      if (example.response !== null) {
        expect(() => JSON.parse(example.response!), key).not.toThrow();
      }
      expect(example.request).not.toContain('<script');
    }
    expect(() => JSON.parse(ERROR_EXAMPLE)).not.toThrow();
    expect(QUICK_START.length).toBeGreaterThanOrEqual(4);
  });
});
