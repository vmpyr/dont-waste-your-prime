import type { Context } from 'hono';
import type { Hono } from 'hono';
import {
  ApiError,
  type EndpointDefinition,
  type EndpointInput,
  type EndpointOutput,
} from '@prime/contracts';
import type { QueryKeyRoot } from '@prime/contracts';
import type { Deps, ServiceCtx } from '../services/context.ts';
import { makeServiceCtx } from '../services/context.ts';
import { systemStore } from '../services/admin/systemStore.ts';
import { resolveAuth, type ResolvedAuth } from './middleware/auth.ts';
import { errorResponse } from './middleware/error.ts';

export type HandlerResult<D extends EndpointDefinition> =
  | Response
  | (EndpointOutput<D> & { conflict?: true });

export interface EndpointMeta {
  /** Query-key roots invalidated on success (published to SSE). */
  invalidate?: QueryKeyRoot[];
  /** ids scoping the invalidation. */
  ids?: string[];
}

export type EndpointHandler<D extends EndpointDefinition> = (
  ctx: ServiceCtx,
  c: Context,
  input: EndpointInput<D>,
) => Promise<HandlerResult<D>>;

/** Path prefixes PATs may never access. */
const PAT_BLOCKED_PREFIXES = ['/admin', '/auth', '/tokens', '/stream', '/account'];

/** Public POST route authenticated by an HMAC query token, not a session. */
const NO_CSRF = ['/notify/action'];

const JSON_CONTENT_TYPE = /^application\/(?:[a-z0-9.+-]+\+)?json\b/i;

/**
 * Register one contract endpoint on the API sub-app: validates input, enforces
 * auth/scope/CSRF, runs the handler, validates the response, replays or stores
 * idempotency, and publishes SSE invalidation on success.
 */
export function registerEndpoint<D extends EndpointDefinition>(
  api: Hono,
  deps: Deps,
  endpoint: D,
  handler: EndpointHandler<D>,
  meta: EndpointMeta = {},
): void {
  const method = endpoint.method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete' | 'put';
  api.on(method, endpoint.path, async (c) => {
    try {
      const input = await parseInput(endpoint, c);
      const auth = await resolveAuth(deps, c);
      enforceAuth(endpoint, auth, c);

      // Idempotency: authenticated writes carrying a client mutation id.
      // `sensitive` endpoints (token/one-time-URL responses) never persist and
      // never replay; keys are bound to method+path so a key can't cross over.
      const idemKey = c.req.header('idempotency-key');
      const principal = auth.principal;
      const idempotent =
        endpoint.idempotent &&
        !endpoint.sensitive &&
        endpoint.method !== 'GET' &&
        principal != null &&
        idemKey != null
          ? { userId: principal.userId, key: `${endpoint.method}#${endpoint.path}@${idemKey}` }
          : null;
      if (idempotent) {
        const prior = await systemStore(deps.db).idempotency.get(idempotent.userId, idempotent.key);
        if (prior) {
          return new Response(prior.response, {
            status: prior.status,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      const ctx = makeServiceCtx(deps, principal?.userId ?? '');
      if (principal?.sessionId) (c as Context).set('sessionId', principal.sessionId);
      const result = await handler(ctx, c, input);

      if (result instanceof Response) {
        // Raw response (ICS, exports, SSE) — sent untouched.
        return result;
      }

      let payload: unknown = result;
      if (isConflict(result)) {
        c.header('X-Prime-Conflict', 'overwritten');
        payload = { ...result };
        delete (payload as { conflict?: unknown }).conflict;
      }

      const serialized = serializeBody(deps, endpoint, payload);

      if (idempotent) {
        await systemStore(deps.db).idempotency.put(
          idempotent.userId,
          idempotent.key,
          200,
          JSON.stringify(serialized),
          deps.clock.now(),
        );
      }

      publishInvalidation(deps, c, meta, ctx);
      return c.json(serialized as object);
    } catch (err) {
      return errorResponse(c, err, deps.logger);
    }
  });
}

function isConflict<D extends EndpointDefinition>(
  r: HandlerResult<D>,
): r is EndpointOutput<D> & { conflict: true } {
  return (
    r != null &&
    typeof r === 'object' &&
    'conflict' in r &&
    (r as { conflict?: unknown }).conflict === true
  );
}

async function parseInput<D extends EndpointDefinition>(
  endpoint: D,
  c: Context,
): Promise<EndpointInput<D>> {
  const input: Record<string, unknown> = {};
  if (endpoint.params) {
    const parsed = endpoint.params.safeParse(c.req.param());
    if (!parsed.success) throw validationError(parsed.error.issues);
    input.params = parsed.data;
  }
  if (endpoint.query) {
    const parsed = endpoint.query.safeParse(c.req.query());
    if (!parsed.success) throw validationError(parsed.error.issues);
    input.query = parsed.data;
  }
  if (endpoint.body) {
    const raw = endpoint.multipart
      ? await (c.req as unknown as { parseBody: () => Promise<Record<string, unknown>> }).parseBody()
      : await awaitJson(c);
    const parsed = endpoint.body.safeParse(raw);
    if (!parsed.success) throw validationError(parsed.error.issues);
    input.body = parsed.data;
  }
  return input as EndpointInput<D>;
}

async function awaitJson(c: Context): Promise<unknown> {
  // JSON endpoints only accept JSON bodies; anything else (text/plain forms,
  // urlencoded) gets 415 — a cross-site form can't produce application/json
  // without tripping CORS preflight.
  const ct = c.req.header('content-type') ?? '';
  if (!JSON_CONTENT_TYPE.test(ct)) {
    throw new ApiError('unsupported_media_type', 'Content-Type must be application/json');
  }
  // Read via the underlying Request (c.req.text() is unreliable across envs).
  let raw = '';
  try {
    raw = await c.req.raw.text();
  } catch {
    return {};
  }
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError('validation', 'Invalid JSON body');
  }
}

function validationError(issues: unknown): ApiError {
  return new ApiError('validation', 'Validation failed', issues);
}

/** Auth mechanism, PAT restrictions, admin role, and CSRF. */
function enforceAuth<D extends EndpointDefinition>(
  endpoint: D,
  auth: ResolvedAuth,
  c: Context,
): void {
  /**
   * CSRF: every non-GET API request (public included) except `/notify/action`
   * must carry `X-Prime-Client: web`, a Bearer token, or a JSON content type.
   * Cookie-authenticated requests are stricter: only the explicit header works
   * (the cookie is exactly what a cross-site browser would send).
   */
  if (endpoint.method !== 'GET' && !NO_CSRF.includes(endpoint.path)) {
    const hasClient = c.req.header('x-prime-client') === 'web';
    const satisfied = auth.viaCookie
      ? hasClient
      : hasClient ||
        /^Bearer\s+/i.test(c.req.header('authorization') ?? '') ||
        JSON_CONTENT_TYPE.test(c.req.header('content-type') ?? '');
    if (!satisfied) {
      throw new ApiError('forbidden', 'Missing X-Prime-Client: web');
    }
  }

  if (endpoint.auth === 'none') return;
  const p = auth.principal;
  if (!p) throw new ApiError('unauthenticated', 'Authentication required');

  if (p.method === 'pat') {
    const blocked = PAT_BLOCKED_PREFIXES.some(
      (prefix) => endpoint.path === prefix || endpoint.path.startsWith(`${prefix}/`),
    );
    if (blocked) throw new ApiError('forbidden', 'PATs cannot access this endpoint');
    if (p.tokenScope === 'read' && endpoint.method !== 'GET') {
      throw new ApiError('forbidden', 'Read-only tokens only allow GET');
    }
  }

  if (endpoint.auth === 'cookie' && p.method !== 'cookie') {
    throw new ApiError('forbidden', 'Session cookie required');
  }

  if (endpoint.scope === 'admin' && p.role !== 'admin') {
    throw new ApiError('forbidden', 'Admin role required');
  }
}

function serializeBody<D extends EndpointDefinition>(
  deps: Deps,
  endpoint: D,
  body: unknown,
): unknown {
  // Production sends the handler output as-is; dev/test re-parse to strip unknowns.
  if (deps.config.nodeEnv === 'production') return body;
  const parsed = endpoint.response.safeParse(body);
  if (!parsed.success) {
    throw new ApiError('internal', 'Response failed validation', parsed.error.issues);
  }
  return parsed.data;
}

function publishInvalidation(deps: Deps, c: Context, meta: EndpointMeta, ctx: ServiceCtx): void {
  if (!meta.invalidate || meta.invalidate.length === 0 || !ctx.userId) return;
  const origin = c.req.header('x-prime-client-id') ?? undefined;
  deps.bus.publish(ctx.userId, {
    type: 'invalidate',
    keys: meta.invalidate,
    ...(meta.ids && meta.ids.length ? { ids: meta.ids } : {}),
    ...(origin ? { origin } : {}),
  });
}