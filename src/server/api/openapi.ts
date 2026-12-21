import { z } from 'zod';
import { APP_VERSION } from '@/lib/version';
import { getSettings } from '@/server/settings/service';
import { ALL_ROUTES } from './routes';
import { errorSchema, itemsQuerySchema } from './schemas';

function toJsonSchema(schema: z.ZodType, io: 'input' | 'output' = 'output'): Record<string, unknown> {
  return z.toJSONSchema(schema, { io, unrepresentable: 'any' }) as Record<string, unknown>;
}

export async function buildOpenApiDocument(): Promise<Record<string, unknown>> {
  const settings = await getSettings();
  const paths: Record<string, Record<string, unknown>> = {};

  for (const route of ALL_ROUTES) {
    const openApiPath = route.metadata.path.replace(/\[([^\]]+)\]/g, '{$1}');
    const parameters: Record<string, unknown>[] = [];
    for (const match of route.metadata.path.matchAll(/\[([^\]]+)\]/g)) {
      parameters.push({ name: match[1], in: 'path', required: true, schema: { type: 'string' } });
    }
    if (route.metadata.method === 'GET' && route.metadata.input === itemsQuerySchema) {
      const jsonSchema = toJsonSchema(itemsQuerySchema, 'input');
      const properties = (jsonSchema.properties ?? {}) as Record<string, Record<string, unknown>>;
      const required = new Set((jsonSchema.required ?? []) as string[]);
      for (const [name, schema] of Object.entries(properties)) {
        parameters.push({ name, in: 'query', required: required.has(name), schema });
      }
    }

    const operation: Record<string, unknown> = {
      summary: route.metadata.summary,
      security: [{ bearerAuth: [] }],
      responses: {
        ...(route.metadata.output
          ? {
              '200': {
                description: 'OK',
                content: { 'application/json': { schema: toJsonSchema(route.metadata.output) } },
              },
            }
          : { '204': { description: 'No Content' } }),
        '400': { description: 'Invalid input', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        '401': { description: 'Unauthorized', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        '403': { description: 'Insufficient scope', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        '404': { description: 'Not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        '429': { description: 'Rate limited', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
      },
    };
    if (parameters.length > 0) operation.parameters = parameters;
    if (route.metadata.input && route.metadata.method !== 'GET') {
      operation.requestBody = {
        required: true,
        content: { 'application/json': { schema: toJsonSchema(route.metadata.input, 'input') } },
      };
    }

    paths[openApiPath] ??= {};
    paths[openApiPath]![route.metadata.method.toLowerCase()] = operation;
  }

  return {
    openapi: '3.1.0',
    info: {
      title: `${settings.siteName} API`,
      version: APP_VERSION,
      description: 'Personal news feed API. Authenticate with a bearer token from Settings.',
    },
    servers: [{ url: '/' }],
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
      schemas: { Error: toJsonSchema(errorSchema) },
    },
  };
}
