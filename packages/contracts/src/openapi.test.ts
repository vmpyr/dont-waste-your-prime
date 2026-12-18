import { describe, expect, it } from 'vitest';
import { buildOpenApi } from './openapi.ts';
import { allEndpoints } from './endpoints/index.ts';
import { VERSION } from './version.ts';

describe('buildOpenApi', () => {
  it('builds a 3.1 document containing every endpoint path', () => {
    const doc = buildOpenApi(allEndpoints, { version: VERSION });
    expect(doc.openapi).toBe('3.1.0');
    const paths = doc.paths as Record<string, unknown>;
    for (const ep of allEndpoints) {
      const openApiPath = ep.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
      expect(paths[openApiPath], `missing path ${openApiPath}`).toBeDefined();
    }
  });

  it('generates path params for templated routes', () => {
    const doc = buildOpenApi(allEndpoints, { version: VERSION });
    const paths = doc.paths as Record<string, { get?: { parameters: unknown[] } }>;
    const complete = paths['/tasks/{id}/complete'] as { post: { parameters: unknown[] } };
    expect(complete.post.parameters).toHaveLength(1);
  });
});
