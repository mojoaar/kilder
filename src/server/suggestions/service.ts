import { and, desc, eq } from 'drizzle-orm';
import { siteSlug } from '@/lib/site';
import { db } from '../db';
import { sources, sourceSuggestions, user, type SourceSuggestionStatus } from '../db/schema';
import { resolveFetchableUrl, type Lookup } from '../sources/fetch';
import { canonicalizeUrl } from '../sources/url';
import { upsertSubscription } from '../subscriptions/service';

export type SuggestionInput = { name: string; url: string; note?: string | null };

function normalizeUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return canonicalizeUrl(parsed.toString());
  } catch {
    return null;
  }
}

export async function createSuggestion(
  userId: string,
  input: SuggestionInput,
): Promise<{ ok: true; id: string } | { error: 'invalid_input' | 'duplicate' }> {
  const name = input.name.trim();
  const note = input.note?.trim() || null;
  const url = normalizeUrl(input.url);
  if (!name || name.length > 60 || !url || url.length > 500 || (note && note.length > 500)) {
    return { error: 'invalid_input' };
  }
  const [existing] = await db
    .select({ id: sourceSuggestions.id })
    .from(sourceSuggestions)
    .where(
      and(
        eq(sourceSuggestions.userId, userId),
        eq(sourceSuggestions.url, url),
        eq(sourceSuggestions.status, 'pending'),
      ),
    )
    .limit(1);
  if (existing) return { error: 'duplicate' };
  const [row] = await db
    .insert(sourceSuggestions)
    .values({ userId, name, url, note })
    .returning({ id: sourceSuggestions.id });
  return { ok: true, id: row!.id };
}

export async function listUserSuggestions(userId: string) {
  return db
    .select()
    .from(sourceSuggestions)
    .where(eq(sourceSuggestions.userId, userId))
    .orderBy(desc(sourceSuggestions.createdAt))
    .limit(100);
}

export type AdminSuggestionView = {
  id: string;
  name: string;
  url: string;
  note: string | null;
  status: SourceSuggestionStatus;
  adminNote: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
  userEmail: string;
  userName: string;
};

export async function listSuggestionsForAdmin(): Promise<AdminSuggestionView[]> {
  return db
    .select({
      id: sourceSuggestions.id,
      name: sourceSuggestions.name,
      url: sourceSuggestions.url,
      note: sourceSuggestions.note,
      status: sourceSuggestions.status,
      adminNote: sourceSuggestions.adminNote,
      createdAt: sourceSuggestions.createdAt,
      reviewedAt: sourceSuggestions.reviewedAt,
      userEmail: user.email,
      userName: user.name,
    })
    .from(sourceSuggestions)
    .innerJoin(user, eq(user.id, sourceSuggestions.userId))
    .orderBy(desc(sourceSuggestions.createdAt))
    .limit(100);
}

export async function reviewSuggestion(
  id: string,
  adminId: string,
  status: Extract<SourceSuggestionStatus, 'done' | 'denied'>,
  adminNote?: string | null,
): Promise<boolean> {
  const note = adminNote?.trim().slice(0, 500) || null;
  const updated = await db
    .update(sourceSuggestions)
    .set({ status, adminNote: note, reviewedAt: new Date(), reviewedBy: adminId })
    .where(eq(sourceSuggestions.id, id))
    .returning({ id: sourceSuggestions.id });
  return updated.length > 0;
}

export async function nextUniqueSourceKey(name: string): Promise<string> {
  const base = siteSlug(name);
  let key = base;
  for (let i = 2; ; i++) {
    const [existing] = await db.select({ id: sources.id }).from(sources).where(eq(sources.key, key)).limit(1);
    if (!existing) return key;
    key = `${base}-${i}`;
  }
}

export async function approveSuggestionAndCreateSource(
  suggestionId: string,
  adminId: string,
  options?: {
    name?: string;
    adminNote?: string | null;
    feedUrl?: string;
    homeUrl?: string;
    lookup?: Lookup;
  },
): Promise<{ ok: true; sourceId: string; sourceKey: string } | { error: 'not_found' | 'invalid_url' }> {
  const [suggestion] = await db
    .select()
    .from(sourceSuggestions)
    .where(eq(sourceSuggestions.id, suggestionId))
    .limit(1);
  if (!suggestion) return { error: 'not_found' };

  const sourceName = options?.name?.trim().slice(0, 60) || suggestion.name;
  const rawFeedUrl = options?.feedUrl?.trim() || suggestion.url;
  let feedUrl: URL;
  let homeUrl: URL;
  try {
    feedUrl = new URL(rawFeedUrl);
    await resolveFetchableUrl(feedUrl, options?.lookup);
    if (options?.homeUrl?.trim()) {
      homeUrl = new URL(options.homeUrl.trim());
      await resolveFetchableUrl(homeUrl, options?.lookup);
    } else {
      homeUrl = new URL(feedUrl.origin);
    }
  } catch {
    return { error: 'invalid_url' };
  }

  const [existingByUrl] = await db
    .select({ id: sources.id, key: sources.key, enabled: sources.enabled })
    .from(sources)
    .where(eq(sources.url, feedUrl.toString()))
    .limit(1);

  let sourceId: string;
  let sourceKey: string;
  if (existingByUrl) {
    sourceId = existingByUrl.id;
    sourceKey = existingByUrl.key;
    if (!existingByUrl.enabled) {
      await db.update(sources).set({ enabled: true, updatedAt: new Date() }).where(eq(sources.id, sourceId));
    }
  } else {
    sourceKey = await nextUniqueSourceKey(sourceName);
    const [created] = await db
      .insert(sources)
      .values({
        key: sourceKey,
        name: sourceName,
        url: feedUrl.toString(),
        homeUrl: homeUrl.toString(),
        kind: 'rss',
      })
      .returning({ id: sources.id });
    sourceId = created!.id;
  }

  await upsertSubscription(suggestion.userId, sourceId);
  await reviewSuggestion(suggestionId, adminId, 'done', options?.adminNote);
  return { ok: true, sourceId, sourceKey };
}
