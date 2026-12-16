// Typed REST client. Fixture mode when VITE_FIXTURES=1.
import {
  ApiError,
  ErrorBodySchema,
  buildPath,
  type EndpointDefinition,
  type EndpointInput,
  type EndpointOutput,
} from '@prime/contracts';
import { fixtureFor } from './fixtures/index.ts';

export interface ApiOptions {
  /** Client mutation id → sent as Idempotency-Key on idempotent writes. */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface ApiResult<E extends EndpointDefinition> {
  data: EndpointOutput<E>;
  /** True when the server returned X-Prime-Conflict: overwritten. */
  conflict: boolean;
  headers: Headers;
}

type RawInput = {
  body?: Record<string, unknown>;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
};

/** Per-tab client id for SSE origin filtering (`X-Prime-Client-Id`). */
let clientId: string | null = null;
export function getClientId(): string {
  if (clientId) return clientId;
  const KEY = 'prime-client-id';
  try {
    clientId = localStorage.getItem(KEY);
    if (!clientId) {
      clientId = crypto.randomUUID();
      localStorage.setItem(KEY, clientId);
    }
  } catch {
    clientId = crypto.randomUUID();
  }
  return clientId;
}

const API_BASE = '/api/v1';

function isWrite(method: string): boolean {
  return method !== 'GET';
}

function toQuery(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

function buildUrl(endpoint: EndpointDefinition, input: RawInput): string {
  const path = buildPath(endpoint as never, input.params as never);
  return `${API_BASE}${path}${input.query ? toQuery(input.query) : ''}`;
}

async function mapError(response: Response): Promise<never> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  const parsed = ErrorBodySchema.safeParse(body);
  if (parsed.success) {
    throw new ApiError(parsed.data.error.code, parsed.data.error.message, parsed.data.error.details);
  }
  throw new ApiError('internal', `Request failed with status ${response.status}`);
}

/** Fixture-mode call: resolve registered data or a sensible empty response. */
async function fixtureCall<E extends EndpointDefinition>(
  endpoint: E,
  input: EndpointInput<E>,
): Promise<ApiResult<E>> {
  const data = fixtureFor(endpoint, input as Record<string, unknown>);
  const resolved = data ?? defaultEmpty(endpoint);
  return { data: resolved as EndpointOutput<E>, conflict: false, headers: new Headers() };
}

function defaultEmpty(endpoint: EndpointDefinition): unknown {
  const schema = endpoint.response;
  // Array responses default to [].
  if (schema && typeof schema === 'object' && '_def' in schema) {
    const def = (schema as { _def?: { typeName?: string } })._def;
    if (def?.typeName === 'ZodArray') return [];
  }
  if (schema && 'safeParse' in schema) {
    const ok = (schema as { safeParse(v: unknown): { success: boolean } }).safeParse([]);
    if (ok.success) return [];
  }
  return {};
}

/**
 * Call an endpoint. Returns typed data plus conflict/headers. Non-GET idempotent
 * endpoints send `Idempotency-Key` (pass `opts.idempotencyKey` for offline-safe ids).
 */
export async function api<E extends EndpointDefinition>(
  endpoint: E,
  input: EndpointInput<E>,
  opts: ApiOptions = {},
): Promise<ApiResult<E>> {
  if (import.meta.env.VITE_FIXTURES === '1') {
    return fixtureCall(endpoint, input);
  }

  const raw = input as RawInput;
  const method = endpoint.method;
  const headers = new Headers({
    'X-Prime-Client': 'web',
    'X-Prime-Client-Id': getClientId(),
  });

  let body: string | undefined;
  if (isWrite(method)) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(raw.body ?? {});
    if (endpoint.idempotent) {
      headers.set('Idempotency-Key', opts.idempotencyKey ?? crypto.randomUUID());
    }
  }

  const response = await fetch(buildUrl(endpoint, raw), {
    method,
    headers,
    body,
    credentials: 'same-origin',
    signal: opts.signal,
  });

  if (!response.ok) {
    await mapError(response);
  }

  const conflict = response.headers.get('X-Prime-Conflict') === 'overwritten';
  const data = (await response.json()) as EndpointOutput<E>;
  return { data, conflict, headers: response.headers };
}