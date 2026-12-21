import { z } from 'zod';
import { getSettings } from '@/server/settings/service';
import { isSourceStale } from '@/server/sources/health';
import { listSources } from '@/server/sources/service';
import { defineRoute } from '../handler';
import { sourceSchema } from '../schemas';

export const getSources = defineRoute({
  method: 'GET',
  path: '/api/v1/sources',
  summary: 'List all sources',
  scope: 'read:sources',
  output: z.object({ data: z.array(sourceSchema) }),
  handler: async () => {
    const [rows, settings] = await Promise.all([listSources(), getSettings()]);
    const now = new Date();
    return {
      data: rows.map((source) => ({
        key: source.key,
        name: source.name,
        url: source.url,
        enabled: source.enabled,
        stale: source.enabled && isSourceStale(source, settings.scrapeIntervalMinutes, now),
      })),
    };
  },
});
