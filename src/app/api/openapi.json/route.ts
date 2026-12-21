import { buildOpenApiDocument } from '@/server/api/openapi';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(await buildOpenApiDocument(), {
    headers: { 'Cache-Control': 'public, max-age=300' },
  });
}
