import { handleMcpRequest } from '@/server/mcp/server';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return handleMcpRequest(request);
}

function methodNotAllowed() {
  return Response.json(
    { error: { code: 'method_not_allowed', message: 'Use POST for MCP requests' } },
    { status: 405, headers: { Allow: 'POST' } },
  );
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
