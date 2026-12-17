import { z } from 'zod';

// Error codes; message copy lives client-side.
export const ERROR_CODES = [
  'unauthenticated',
  'forbidden',
  'not_found',
  'validation',
  'invalid_transition',
  'conflict',
  'rate_limited',
  'setup_required',
  'registration_closed',
  'token_invalid',
  'unsupported_media_type',
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export const ErrorCodeSchema = z.enum(ERROR_CODES);

export const ERROR_STATUS: Record<ErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  validation: 422,
  invalid_transition: 409,
  conflict: 409,
  rate_limited: 429,
  setup_required: 409,
  registration_closed: 403,
  token_invalid: 410,
  unsupported_media_type: 415,
  internal: 500,
};

// Wire shape `{ "error": { code, message, details? } }`.
export const ErrorBodySchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBodySchema>;

// Usable on server (throw) and client (map response); status derived from code.
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.details = details;
  }
}
