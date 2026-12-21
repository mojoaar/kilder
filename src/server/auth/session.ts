import { cache } from 'react';
import { headers } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { user } from '../db/auth-schema';
import { getAuth } from './auth';

/** Resolves a session for raw headers and rejects banned accounts. */
export async function getSessionForHeaders(requestHeaders: Headers) {
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const [row] = await db
    .select({ banned: user.banned, banExpires: user.banExpires })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);
  const now = Date.now();
  if (row?.banned && (!row.banExpires || row.banExpires.getTime() > now)) return null;
  return session;
}

/** Memoized per request so layout, metadata and pages share one session lookup. */
export const getSession = cache(async () => getSessionForHeaders(await headers()));

export const getCurrentUser = cache(async () => {
  const session = await getSession();
  return session?.user ?? null;
});
