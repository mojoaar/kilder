import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db';
import { sourceSuggestions, user, type SourceSuggestionStatus } from '../db/schema';
import { canonicalizeUrl } from '../sources/url';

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
    .orderBy(desc(sourceSuggestions.createdAt));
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
    .orderBy(desc(sourceSuggestions.createdAt));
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
