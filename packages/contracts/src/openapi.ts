import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import type { EndpointDefinition } from './endpoint.ts';

// Builds an OpenAPI 3.1 document from the endpoint contracts. Schemas are inlined per
// operation (no named components); extendZodWithOpenApi is not needed — v9.x handles plain
// zod v4 schemas (see README) and we never call `.openapi()`.
export function buildOpenApi(endpoints: EndpointDefinition[], opts: { version: string }): Record<string, unknown> {
  const registry = new OpenAPIRegistry();

  for (const ep of endpoints) {
    const path = ep.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
    const request: { params?: unknown; query?: unknown; body?: unknown } = {};
    if (ep.params) request.params = ep.params;
    if (ep.query) request.query = ep.query;
    if (ep.body) {
      const mediaType = ep.multipart ? 'multipart/form-data' : 'application/json';
      request.body = { content: { [mediaType]: { schema: ep.body } } };
    }

    registry.registerPath({
      method: ep.method.toLowerCase() as RouteConfig['method'],
      path,
      description: ep.description,
      request: ep.params || ep.query || ep.body ? (request as RouteConfig['request']) : undefined,
      responses: {
        200: {
          description: 'OK',
          content: { 'application/json': { schema: ep.response } },
        },
      },
    });
  }

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: { title: 'Prime API', version: opts.version },
    servers: [{ url: '/api/v1' }],
  }) as unknown as Record<string, unknown>;
}
