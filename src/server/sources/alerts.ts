import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { user } from '../db/auth-schema';
import { activeUserWhere } from '../auth/ban';
import { getEnv } from '../env';
import { sendEmail } from '../email/send';
import { renderFailureAlertEmail } from '../email/templates';
import { toLocale } from '../../i18n/routing';
import { getSettings } from '../settings/service';
import { logger } from '../logger';

/** Emails verified admins when a source transitions from healthy to failing. */
export async function notifySourceFailure(
  sourceName: string,
  error: string,
  now: Date = new Date(),
): Promise<number> {
  try {
    const settings = await getSettings();
    if (!settings.failureAlerts) return 0;
    const admins = await db
      .select({ email: user.email, locale: user.locale })
      .from(user)
      .where(and(eq(user.role, 'admin'), eq(user.emailVerified, true), activeUserWhere(now)));
    const adminUrl = `${getEnv().APP_URL.replace(/\/+$/, '')}/admin`;
    let sent = 0;
    for (const admin of admins) {
      try {
        const mail = await renderFailureAlertEmail(toLocale(admin.locale ?? 'en'), {
          sourceName,
          error,
          at: now,
          adminUrl,
        });
        await sendEmail({ to: admin.email, ...mail });
        sent++;
      } catch (sendError) {
        logger.error({ err: sendError }, 'failure alert email failed');
      }
    }
    return sent;
  } catch (err) {
    logger.error({ err }, 'failure alert dispatch failed');
    return 0;
  }
}
