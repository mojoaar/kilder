import { ZodError } from 'zod';
import { checkRateLimit, LIMITS, rateLimitHeaders, type RateLimitResult } from './rate-limit';
import { clientIp } from './client-ip';
import { getEnv } from '../env';
import { logger } from '../logger';
import { resolveApiToken, SCOPES, TOKEN_PREFIX, type Scope } from './token';
import { resolveBearerSession } from '../auth/session';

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
  logger.error({ err: error }, 'Unhandled API error');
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
  const raw = match[1]!.trim();
  let identity: Identity | null = null;
  if (raw.startsWith(TOKEN_PREFIX)) {
    identity = await resolveApiToken(raw);
  } else {
    const session = await resolveBearerSession(header);
    if (session) {
      identity = { tokenId: `session:${session.sessionId}`, userId: session.userId, scopes: [...SCOPES] };
    }
  }
  if (!identity) {
    const failed = await checkRateLimit(`apifail:${clientIp(request.headers, getEnv().TRUSTED_PROXY_IPS)}`, LIMITS.invalidToken);
    if (!failed.allowed) {
      throw new ApiError(429, 'rate_limited', 'Too many invalid token attempts', {
        ...rateLimitHeaders(failed),
        'Retry-After': String(Math.max(1, Math.ceil((failed.resetAt - Date.now()) / 1000))),
      });
    }
    throw new ApiError(401, 'unauthorized', 'Invalid or revoked token');
  }
  if (scope && !identity.scopes.includes(scope)) {
    throw new ApiError(403, 'insufficient_scope', `Token lacks the ${scope} scope`);
  }
  const rateLimit = await checkRateLimit(`api:${identity.tokenId}`, LIMITS.api);
  if (!rateLimit.allowed) {
    throw new ApiError(429, 'rate_limited', 'Rate limit exceeded', {
      ...rateLimitHeaders(rateLimit),
      'Retry-After': String(Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000))),
    });
  }
  return { ...identity, rateLimit };
}
