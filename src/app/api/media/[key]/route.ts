import { eq } from 'drizzle-orm';
import { db } from '@/server/db';
import { items } from '@/server/db/schema';
import { isValidMediaKey, readMedia } from '@/server/media/store';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ key: string }> }) {
  const { key } = await context.params;
  if (!isValidMediaKey(key)) return new Response('Not found', { status: 404 });
  const bytes = await readMedia(key);
  if (!bytes) {
    // The file is gone; clear the dangling key so the next scrape re-enriches the item.
    try {
      await db.update(items).set({ imageKey: null }).where(eq(items.imageKey, key));
    } catch {
      // best effort; the 404 is still the right response
    }
    return new Response('Not found', { status: 404 });
  }
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
