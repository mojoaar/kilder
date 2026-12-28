import { cache } from 'react';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { settings } from '../db/schema';
import { THEMES } from '../../lib/theme';
import { WIDTHS } from '../../lib/layout';
import { decryptSecret, encryptSecret, isEncryptedSecret } from '../../lib/crypto';
import { getEnv } from '../env';

export const settingsSchema = z.object({
  siteName: z.string().trim().min(1).max(60),
  siteDescription: z.string().trim().min(1).max(300),
  registrationOpen: z.boolean(),
  scrapeIntervalMinutes: z.number().int().min(1).max(1440),
  retentionDays: z.number().int().min(1).max(365),
  retentionMaxItems: z.number().int().min(1).max(1000),
  defaultTheme: z.enum(THEMES),
  defaultWidth: z.enum(WIDTHS),
  showTags: z.boolean(),
  pageSize: z.number().int().min(5).max(200),
  emailTransport: z.enum(['auto', 'resend', 'file']),
  emailFrom: z.string().trim().min(1).max(200),
  resendApiKey: z.string().trim().max(200),
  turnstileEnabled: z.boolean(),
  turnstileSiteKey: z.string().trim().max(200),
  turnstileSecretKey: z.string().trim().max(200),
  feedMaxItems: z.number().int().min(1).max(500),
  failureAlerts: z.boolean(),
  seasonalEffects: z.boolean(),
});

export type Settings = z.infer<typeof settingsSchema>;

const SECRET_SETTING_KEYS = new Set(['resendApiKey', 'turnstileSecretKey']);

export const DEFAULT_SETTINGS: Settings = {
  siteName: 'Kilder',
  siteDescription: 'News from the sources you follow, in one place.',
  registrationOpen: true,
  scrapeIntervalMinutes: 10,
  retentionDays: 7,
  retentionMaxItems: 50,
  defaultTheme: 'fjord',
  defaultWidth: 'wide',
  showTags: true,
  pageSize: 30,
  emailTransport: 'auto',
  emailFrom: 'Kilder <noreply@localhost>',
  resendApiKey: '',
  turnstileEnabled: false,
  turnstileSiteKey: '',
  turnstileSecretKey: '',
  feedMaxItems: 100,
  failureAlerts: false,
  seasonalEffects: true,
};

/** Defaults merged with stored rows; a corrupted stored value falls back to its default. */
export async function getSettings(): Promise<Settings> {
  const rows = await db.select().from(settings);
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (!(row.key in settingsSchema.shape)) continue;
    let value: unknown = row.value;
    if (SECRET_SETTING_KEYS.has(row.key) && typeof value === 'string' && value) {
      try {
        value = decryptSecret(value, getEnv().BETTER_AUTH_SECRET);
      } catch {
        value = '';
      }
    }
    const result = settingsSchema.shape[row.key as keyof Settings].safeParse(value);
    if (result.success) merged[row.key] = result.data;
  }
  return merged as Settings;
}

/** Per-request memoized settings for server components; mutations use getSettings(). */
export const getRequestSettings = cache(getSettings);

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const parsed = settingsSchema.partial().parse(patch);
  const entries = Object.entries(parsed).filter(([, value]) => value !== undefined);
  for (const [key, value] of entries) {
    const stored =
      SECRET_SETTING_KEYS.has(key) && typeof value === 'string' && value
        ? encryptSecret(value, getEnv().BETTER_AUTH_SECRET)
        : value;
    await db
      .insert(settings)
      .values({ key, value: stored })
      .onConflictDoUpdate({ target: settings.key, set: { value: stored, updatedAt: new Date() } });
  }
  return getSettings();
}

/** Rewrites a legacy plaintext Resend key row as encrypted; safe to call on every startup. */
export async function encryptLegacySettingsSecrets(): Promise<void> {
  const [row] = await db.select().from(settings).where(eq(settings.key, 'resendApiKey')).limit(1);
  if (!row || typeof row.value !== 'string' || !row.value || isEncryptedSecret(row.value)) return;
  await db
    .update(settings)
    .set({ value: encryptSecret(row.value, getEnv().BETTER_AUTH_SECRET), updatedAt: new Date() })
    .where(eq(settings.key, 'resendApiKey'));
}
