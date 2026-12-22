import { and, eq, isNull, lte, or, type SQL } from 'drizzle-orm';
import { user } from '../db/auth-schema';

export function isUserBanned(
  row: { banned?: boolean | null; banExpires?: Date | null },
  now: Date = new Date(),
): boolean {
  return Boolean(row.banned && (!row.banExpires || row.banExpires.getTime() > now.getTime()));
}

export function activeUserWhere(now: Date = new Date()): SQL {
  return or(isNull(user.banned), eq(user.banned, false), and(eq(user.banned, true), lte(user.banExpires, now)))!;
}
