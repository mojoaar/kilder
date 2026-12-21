import { readAvatar } from '@/server/media/avatar';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ userId: string }> }) {
  const { userId } = await context.params;
  const bytes = await readAvatar(userId);
  if (!bytes) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
