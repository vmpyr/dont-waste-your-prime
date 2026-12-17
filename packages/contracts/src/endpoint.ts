import { z } from 'zod';

export const HTTP_METHODS = ['GET', 'POST', 'PATCH', 'DELETE', 'PUT'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

// Data-access level; auth mechanism defaults from it (see defineEndpoint).
export type EndpointScope = 'public' | 'read' | 'rw' | 'admin';

// 'cookie' = session cookie only; 'any' = cookie or bearer PAT; 'none' = unauthenticated.
export type EndpointAuth = 'cookie' | 'any' | 'none';

export interface EndpointDefinition {
  method: HttpMethod;
  path: string;
  params?: z.ZodTypeAny;
  query?: z.ZodTypeAny;
  body?: z.ZodTypeAny;
  response: z.ZodTypeAny;
  scope: EndpointScope;
  auth?: EndpointAuth;
  // Writes support Idempotency-Key + baseVersion LWW; defaults to true for non-GET.
  idempotent?: boolean;
  // Body is multipart/form-data (body described as z.any()).
  multipart?: boolean;
  // Responses contain secrets (tokens, one-time URLs) — idempotency is skipped
  // so the plaintext secret is never persisted in applied_mutations.
  sensitive?: boolean;
  description?: string;
}

const authForScope = (scope: EndpointScope): EndpointAuth =>
  scope === 'public' ? 'none' : scope === 'admin' ? 'cookie' : 'any';

// Declares one endpoint; returns a frozen object with resolved auth/idempotent.
export function defineEndpoint<const D extends EndpointDefinition>(
  def: D,
): Readonly<D & { auth: EndpointAuth; idempotent: boolean }> {
  return Object.freeze({
    ...def,
    auth: def.auth ?? authForScope(def.scope),
    idempotent: def.idempotent ?? def.method !== 'GET',
  });
}

type InputPart<E, K extends 'params' | 'query' | 'body'> = E extends { [P in K]: z.ZodTypeAny }
  ? { [P in K]: z.infer<E[P]> }
  : object;

// Input object for an endpoint call: only the parts the endpoint declares.
export type EndpointInput<E> = InputPart<E, 'params'> & InputPart<E, 'query'> & InputPart<E, 'body'>;

export type EndpointOutput<E> = E extends { response: z.ZodTypeAny } ? z.infer<E['response']> : never;

// Replaces `:param` segments with values.
export function buildPath(
  endpoint: { path: string; params?: z.ZodTypeAny },
  params?: Record<string, unknown>,
): string {
  if (endpoint.params == null || params == null) return endpoint.path;
  return endpoint.path.replace(/:([A-Za-z0-9_]+)/g, (match: string, key: string) => {
    const value = params[key];
    return value == null ? match : String(value);
  });
}

// List envelope `{items, nextCursor}` with cursor+limit paging.
export function Paginated<T extends z.ZodTypeAny>(schema: T) {
  return z.object({ items: z.array(schema), nextCursor: z.string().nullable() });
}
export type Paginated<T> = { items: T[]; nextCursor: string | null };

export const PaginationQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type PaginationQuery = z.infer<typeof PaginationQuery>;

export const OkResponseSchema = z.object({ ok: z.literal(true) });
export type OkResponse = z.infer<typeof OkResponseSchema>;
