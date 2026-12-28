import { cache } from 'react';
import { headers } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { user } from '../db/auth-schema';
import { getEnv } from '../env';
import { getAuth } from './auth';
import { isUserBanned } from './ban';

/** Resolves a session for raw headers and rejects banned accounts. */
export async function getSessionForHeaders(requestHeaders: Headers) {
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const [row] = await db
    .select({ banned: user.banned, banExpires: user.banExpires })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);
  if (!row || isUserBanned(row)) return null;
  return session;
}

/** Resolves a native `Authorization: Bearer <token>` session token via Better Auth. */
export async function resolveBearerSession(
  authorizationHeader: string | null,
): Promise<{ sessionId: string; userId: string } | null> {
  if (!authorizationHeader || !/^Bearer\s+\S+/i.test(authorizationHeader)) return null;
  const response = await getAuth().handler(
    new Request(new URL('/api/auth/get-session', getEnv().APP_URL), {
      method: 'GET',
      headers: { authorization: `Bearer ${authorizationHeader.replace(/^Bearer\s+/i, '').trim()}` },
    }),
  );
  if (!response.ok) return null;
  const body = (await response.json().catch(() => null)) as {
    session?: { id?: unknown };
    user?: { id?: unknown };
  } | null;
  const sessionId = body?.session?.id;
  const userId = body?.user?.id;
  if (typeof sessionId !== 'string' || typeof userId !== 'string') return null;
  const [row] = await db
    .select({ banned: user.banned, banExpires: user.banExpires })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row || isUserBanned(row)) return null;
  return { sessionId, userId };
}

/** Memoized per request so layout, metadata and pages share one session lookup. */
export const getSession = cache(async () => getSessionForHeaders(await headers()));

export const getCurrentUser = cache(async () => {
  const session = await getSession();
  return session?.user ?? null;
});
