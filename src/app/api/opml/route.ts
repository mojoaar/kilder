import { getSessionForHeaders } from '@/server/auth/session';
import { exportOpmlForUser } from '@/server/subscriptions/opml';

export async function GET(request: Request): Promise<Response> {
  const session = await getSessionForHeaders(request.headers);
  if (!session) {
    return new Response('Unauthorized', { status: 401 });
  }
  const xml = await exportOpmlForUser(session.user.id);
  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'text/x-opml; charset=utf-8',
      'Content-Disposition': 'attachment; filename="kilder-subscriptions.opml"',
      'Cache-Control': 'private, no-store',
    },
  });
}
