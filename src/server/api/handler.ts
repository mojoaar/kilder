import type { ZodType } from 'zod';
import { authenticateApi, errorResponse, jsonResponse, ApiError, type Identity } from './http';
import { rateLimitHeaders, type RateLimitResult } from './rate-limit';
import { withCors } from './cors';
import type { Scope } from './token';

export type RouteMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type RouteMetadata = {
  method: RouteMethod;
  path: string;
  summary: string;
  scope?: Scope;
  input?: ZodType;
  output?: ZodType;
};

export type RouteConfig<Input, Output> = {
  method: RouteMethod;
  path: string;
  summary: string;
  scope?: Scope;
  input?: ZodType<Input>;
  output?: ZodType<Output>;
  handler: (ctx: {
    request: Request;
    identity: Identity;
    input: Input;
    params: Record<string, string>;
    rateLimit: RateLimitResult;
  }) => Promise<Output>;
};

export type RouteHandler = (
  request: Request,
  context?: { params?: Promise<Record<string, string>> },
) => Promise<Response>;

export function defineRoute<Input = undefined, Output = void>(config: RouteConfig<Input, Output>): {
  metadata: RouteMetadata;
  handler: RouteHandler;
} {
  const metadata: RouteMetadata = {
    method: config.method,
    path: config.path,
    summary: config.summary,
    scope: config.scope,
    input: config.input,
    output: config.output,
  };

  async function handler(
    request: Request,
    context?: { params?: Promise<Record<string, string>> },
  ): Promise<Response> {
    try {
      const params = context?.params ? await context.params : {};
      const auth = await authenticateApi(request, config.scope);
      const identity: Identity = { userId: auth.userId, tokenId: auth.tokenId, scopes: auth.scopes };

      let input: unknown;
      if (config.input) {
        if (config.method === 'GET') {
          const url = new URL(request.url);
          input = config.input.parse(Object.fromEntries(url.searchParams.entries()));
        } else {
          let body: unknown;
          try {
            body = await request.json();
          } catch {
            throw new ApiError(400, 'invalid_json', 'Malformed JSON body');
          }
          input = config.input.parse(body);
        }
      }

      const result = await config.handler({
        request,
        identity,
        input: input as Input,
        params,
        rateLimit: auth.rateLimit,
      });
      const headers = rateLimitHeaders(auth.rateLimit);
      if (!config.output) return withCors(request, new Response(null, { status: 204, headers }));
      const output = config.output.parse(result);
      return withCors(request, jsonResponse(output, { headers }));
    } catch (error) {
      return withCors(request, errorResponse(error));
    }
  }

  return { metadata, handler };
}
