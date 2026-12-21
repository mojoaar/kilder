import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db';
import { apiTokens } from '../db/schema';
import { user } from '../db/auth-schema';

import { TOKEN_PREFIX } from '../../lib/scopes';
import type { Scope } from '../../lib/scopes';
export { SCOPES, TOKEN_PREFIX, type Scope } from '../../lib/scopes';

const LAST_USED_THROTTLE_MS = 60_000;

export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export function generateApiToken(): { raw: string; hash: string; prefix: string } {
  const raw = TOKEN_PREFIX + randomBytes(32).toString('base64url');
  return { raw, hash: hashToken(raw), prefix: raw.slice(0, 16) };
}

export async function createApiToken(
  userId: string,
  name: string,
  scopes: Scope[],
): Promise<{ id: string; raw: string; prefix: string }> {
  const { raw, hash, prefix } = generateApiToken();
  const [row] = await db
    .insert(apiTokens)
    .values({ userId, name, tokenHash: hash, prefix, scopes })
    .returning({ id: apiTokens.id });
  return { id: row!.id, raw, prefix };
}

export type ApiTokenView = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  lastUsedAt: Date | null;
  createdAt: Date;
  revokedAt: Date | null;
};

export async function listApiTokens(userId: string): Promise<ApiTokenView[]> {
  return db
    .select({
      id: apiTokens.id,
      name: apiTokens.name,
      prefix: apiTokens.prefix,
      scopes: apiTokens.scopes,
      lastUsedAt: apiTokens.lastUsedAt,
      createdAt: apiTokens.createdAt,
      revokedAt: apiTokens.revokedAt,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt));
}

export async function revokeApiToken(userId: string, id: string): Promise<boolean> {
  const updated = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)))
    .returning({ id: apiTokens.id });
  return updated.length > 0;
}

export async function resolveApiToken(
  raw: string,
): Promise<{ tokenId: string; userId: string; scopes: Scope[] } | null> {
  if (!raw || !raw.startsWith(TOKEN_PREFIX)) return null;
  const [joined] = await db
    .select({ token: apiTokens, banned: user.banned, banExpires: user.banExpires })
    .from(apiTokens)
    .innerJoin(user, eq(user.id, apiTokens.userId))
    .where(eq(apiTokens.tokenHash, hashToken(raw)))
    .limit(1);
  if (!joined || joined.token.revokedAt) return null;

  const now = new Date();
  if (joined.banned && (!joined.banExpires || joined.banExpires.getTime() > now.getTime())) return null;
  const row = joined.token;
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > LAST_USED_THROTTLE_MS) {
    await db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, row.id));
  }
  return { tokenId: row.id, userId: row.userId, scopes: row.scopes as Scope[] };
}
