import { ZodError } from 'zod';
import { checkRateLimit, rateLimitHeaders, type RateLimitResult } from './rate-limit';
import { resolveApiToken, type Scope } from './token';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public headers: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function jsonResponse(
  data: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 200;
  const body = status === 204 || data === undefined ? null : JSON.stringify(data);
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...init.headers },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return jsonResponse(
      { error: { code: error.code, message: error.message } },
      { status: error.status, headers: error.headers },
    );
  }
  if (error instanceof ZodError) {
    return jsonResponse(
      {
        error: {
          code: 'invalid_input',
          message: 'Invalid input',
          details: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      },
      { status: 400 },
    );
  }
  console.error('Unhandled API error', error);
  return jsonResponse(
    { error: { code: 'internal_error', message: 'Internal server error' } },
    { status: 500 },
  );
}

export type Identity = { userId: string; tokenId: string; scopes: Scope[] };
export type ApiContext = Identity & { rateLimit: RateLimitResult };

export async function authenticateApi(request: Request, scope?: Scope): Promise<ApiContext> {
  const header = request.headers.get('authorization') ?? '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new ApiError(401, 'unauthorized', 'Missing bearer token');
  const token = await resolveApiToken(match[1]!.trim());
  if (!token) throw new ApiError(401, 'unauthorized', 'Invalid or revoked token');
  if (scope && !token.scopes.includes(scope)) {
    throw new ApiError(403, 'insufficient_scope', `Token lacks the ${scope} scope`);
  }
  const rateLimit = checkRateLimit(token.tokenId);
  if (!rateLimit.allowed) {
    throw new ApiError(429, 'rate_limited', 'Rate limit exceeded', {
      ...rateLimitHeaders(rateLimit),
      'Retry-After': String(Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000))),
    });
  }
  return { ...token, rateLimit };
}
