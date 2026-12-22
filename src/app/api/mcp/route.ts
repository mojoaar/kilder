import { handleMcpRequest } from '@/server/mcp/server';
import { preflight, withCors } from '@/server/api/cors';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return withCors(request, await handleMcpRequest(request));
}

export const OPTIONS = preflight;

function methodNotAllowed(request: Request) {
  return withCors(
    request,
    Response.json(
      { error: { code: 'method_not_allowed', message: 'Use POST for MCP requests' } },
      { status: 405, headers: { Allow: 'POST' } },
    ),
  );
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
