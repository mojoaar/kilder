import { createHmac, timingSafeEqual } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db';
import { feedTokens } from '../db/schema';
import { user } from '../db/auth-schema';
import { getEnv } from '../env';

function sign(userId: string, version: number): string {
  return createHmac('sha256', getEnv().BETTER_AUTH_SECRET)
    .update(`feed:${userId}:${version}`)
    .digest('base64url');
}

function formatToken(userId: string, version: number): string {
  return `kf_${userId}_${sign(userId, version)}`;
}

export async function getFeedToken(userId: string): Promise<string> {
  const [existing] = await db.select().from(feedTokens).where(eq(feedTokens.userId, userId)).limit(1);
  if (existing) return formatToken(userId, existing.version);
  await db.insert(feedTokens).values({ userId, version: 0 }).onConflictDoNothing();
  const [row] = await db.select().from(feedTokens).where(eq(feedTokens.userId, userId)).limit(1);
  return formatToken(userId, row!.version);
}

export async function regenerateFeedToken(userId: string): Promise<string> {
  const now = new Date();
  const [row] = await db
    .insert(feedTokens)
    .values({ userId, version: 1, rotatedAt: now })
    .onConflictDoUpdate({
      target: feedTokens.userId,
      set: { version: sql`${feedTokens.version} + 1`, rotatedAt: now },
    })
    .returning();
  return formatToken(userId, row!.version);
}

export async function resolveFeedToken(token: string): Promise<string | null> {
  if (!token.startsWith('kf_')) return null;
  const rest = token.slice(3);
  const separator = rest.indexOf('_');
  if (separator <= 0) return null;
  const userId = rest.slice(0, separator);
  const signature = rest.slice(separator + 1);
  if (!signature) return null;

  const [row] = await db.select().from(feedTokens).where(eq(feedTokens.userId, userId)).limit(1);
  if (!row) return null;

  const expected = Buffer.from(sign(userId, row.version));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  const [owner] = await db
    .select({ banned: user.banned, banExpires: user.banExpires })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!owner) return null;
  const now = new Date();
  if (owner.banned && (!owner.banExpires || owner.banExpires.getTime() > now.getTime())) return null;
  return userId;
}

export function feedUrls(token: string): { rss: string; atom: string } {
  const base = getEnv().APP_URL.replace(/\/+$/, '');
  return { rss: `${base}/feeds/${token}/rss.xml`, atom: `${base}/feeds/${token}/atom.xml` };
}
