import { cache } from 'react';
import { z } from 'zod';
import { db } from '../db';
import { settings } from '../db/schema';
import { THEMES } from '../../lib/theme';

export const settingsSchema = z.object({
  siteName: z.string().trim().min(1).max(60),
  siteDescription: z.string().trim().min(1).max(300),
  registrationOpen: z.boolean(),
  scrapeIntervalMinutes: z.number().int().min(1).max(1440),
  retentionDays: z.number().int().min(1).max(365),
  retentionMaxItems: z.number().int().min(1).max(1000),
  defaultTheme: z.enum(THEMES),
  showTags: z.boolean(),
  pageSize: z.number().int().min(5).max(200),
  emailTransport: z.enum(['auto', 'resend', 'file']),
  emailFrom: z.string().trim().min(1).max(200),
  resendApiKey: z.string().trim().max(200),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  siteName: 'Kilder',
  siteDescription: 'News from the sources you follow, in one place.',
  registrationOpen: true,
  scrapeIntervalMinutes: 10,
  retentionDays: 7,
  retentionMaxItems: 50,
  defaultTheme: 'fjord',
  showTags: true,
  pageSize: 30,
  emailTransport: 'auto',
  emailFrom: 'Kilder <noreply@localhost>',
  resendApiKey: '',
};

/** Defaults merged with stored rows; a corrupted stored value falls back to its default. */
export async function getSettings(): Promise<Settings> {
  const rows = await db.select().from(settings);
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (!(row.key in settingsSchema.shape)) continue;
    const result = settingsSchema.shape[row.key as keyof Settings].safeParse(row.value);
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
    await db
      .insert(settings)
      .values({ key, value })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  }
  return getSettings();
}
