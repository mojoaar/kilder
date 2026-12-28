import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { eq } from 'drizzle-orm';
import { settings } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { DEFAULT_SETTINGS, encryptLegacySettingsSecrets, getSettings, updateSettings } from './service';

describe('settings service', () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('returns defaults on an empty table', async () => {
    const current = await getSettings();
    expect(current).toEqual(DEFAULT_SETTINGS);
    expect(current.defaultWidth).toBe('wide');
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

  it('stores the Resend API key encrypted and reads it back decrypted', async () => {
    await updateSettings({ resendApiKey: 're_live_secret' });
    const [row] = await db.select().from(settings).where(eq(settings.key, 'resendApiKey'));
    expect(typeof row!.value).toBe('string');
    expect(String(row!.value)).toMatch(/^v1:/);
    expect(String(row!.value)).not.toContain('re_live_secret');
    expect((await getSettings()).resendApiKey).toBe('re_live_secret');
  });

  it('stores the Turnstile secret key encrypted and reads it back decrypted', async () => {
    await updateSettings({ turnstileSecretKey: 'ts_live_secret' });
    const [row] = await db.select().from(settings).where(eq(settings.key, 'turnstileSecretKey'));
    expect(typeof row!.value).toBe('string');
    expect(String(row!.value)).toMatch(/^v1:/);
    expect(String(row!.value)).not.toContain('ts_live_secret');
    expect((await getSettings()).turnstileSecretKey).toBe('ts_live_secret');
  });

  it('encrypts a legacy plaintext key row', async () => {
    await db.insert(settings).values({ key: 'resendApiKey', value: 're_legacy' });
    expect((await getSettings()).resendApiKey).toBe('re_legacy');
    await encryptLegacySettingsSecrets();
    const [row] = await db.select().from(settings).where(eq(settings.key, 'resendApiKey'));
    expect(String(row!.value)).toMatch(/^v1:/);
    expect((await getSettings()).resendApiKey).toBe('re_legacy');
  });

  it('falls back to the default for a corrupted stored value', async () => {
    await db.insert(settings).values({ key: 'retentionDays', value: 'oops' });
    expect((await getSettings()).retentionDays).toBe(DEFAULT_SETTINGS.retentionDays);
  });
});
