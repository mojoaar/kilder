import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { settings } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { DEFAULT_SETTINGS, getSettings, updateSettings } from './service';

describe('settings service', () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('returns defaults on an empty table', async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('persists only the patched keys and returns merged settings', async () => {
    const updated = await updateSettings({ registrationOpen: false, retentionDays: 14 });
    expect(updated.registrationOpen).toBe(false);
    expect(updated.retentionDays).toBe(14);
    expect(updated.scrapeIntervalMinutes).toBe(DEFAULT_SETTINGS.scrapeIntervalMinutes);
    const rows = await db.select().from(settings);
    expect(rows).toHaveLength(2);
  });

  it('rejects invalid values', async () => {
    await expect(updateSettings({ retentionDays: 0 })).rejects.toThrow();
    await expect(updateSettings({ siteName: '' })).rejects.toThrow();
  });

  it('falls back to the default for a corrupted stored value', async () => {
    await db.insert(settings).values({ key: 'retentionDays', value: 'oops' });
    expect((await getSettings()).retentionDays).toBe(DEFAULT_SETTINGS.retentionDays);
  });
});
