import { z } from 'zod';
import type { EpochMs } from '@prime/contracts';

export const VERSION = '0.0.0';

/** AGPL "Source code" link surfaced on `GET /instance` (PRIME_SOURCE_URL). */
export const SOURCE_URL = 'https://github.com/vmpyr/dont-waste-your-prime';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

const envSchema = z.object({
  NODE_ENV: z.enum(NODE_ENVS).default('development'),
  PRIME_PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  PRIME_DATA_DIR: z.string().default('/data'),
  PRIME_DATABASE_URL: z.string().optional(),
  PRIME_PUBLIC_URL: z.string().default('http://localhost:8080'),
  PRIME_SECRET_KEY: z.string().optional(),
  PRIME_TRUST_PROXY: z
    .union([z.boolean(), z.enum(['true', '1']), z.enum(['false', '0'])])
    .transform((v) => v === true || v === 'true' || v === '1')
    .default(false),
  PRIME_LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  PRIME_TEST_NOW: z.string().optional(),
  PRIME_VAPID_SUBJECT: z.string().optional(),
  PRIME_NOTIFY_ALLOW_PRIVATE: z
    .union([z.boolean(), z.enum(['true', '1']), z.enum(['false', '0'])])
    .transform((v) => v === true || v === 'true' || v === '1')
    .default(false),
});

export interface Config {
  nodeEnv: NodeEnv;
  /** listen port */
  port: number;
  /** sqlite data dir / secret key dir */
  dataDir: string;
  /** normalized datasource URL (sqlite or postgres) */
  databaseUrl: string;
  publicUrl: string;
  secretKey?: string;
  trustProxy: boolean;
  logLevel: LogLevel;
  sourceUrl: string;
  /** Optional explicit VAPID contact; default derived from PRIME_PUBLIC_URL. */
  vapidSubject?: string;
  /** PRIME_NOTIFY_ALLOW_PRIVATE — allow ntfy/Gotify servers on private networks. */
  notifyAllowPrivate: boolean;
  /** frozen clock instant; only honored when nodeEnv === 'test' */
  testNow?: EpochMs;
  /** Back-compat alias for older call sites. */
  PRIME_PORT: number;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.parse(env);
  const databaseUrl = parsed.PRIME_DATABASE_URL ?? `sqlite:${parsed.PRIME_DATA_DIR}/prime.db`;
  const testNow =
    parsed.NODE_ENV === 'test' && parsed.PRIME_TEST_NOW != null
      ? Date.parse(parsed.PRIME_TEST_NOW)
      : undefined;
  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PRIME_PORT,
    dataDir: parsed.PRIME_DATA_DIR,
    databaseUrl,
    publicUrl: parsed.PRIME_PUBLIC_URL,
    ...(parsed.PRIME_SECRET_KEY != null ? { secretKey: parsed.PRIME_SECRET_KEY } : {}),
    trustProxy: parsed.PRIME_TRUST_PROXY,
    logLevel: parsed.PRIME_LOG_LEVEL,
    sourceUrl: SOURCE_URL,
    ...(parsed.PRIME_VAPID_SUBJECT != null ? { vapidSubject: parsed.PRIME_VAPID_SUBJECT } : {}),
    notifyAllowPrivate: parsed.PRIME_NOTIFY_ALLOW_PRIVATE,
    ...(testNow != null && Number.isFinite(testNow) ? { testNow } : {}),
    PRIME_PORT: parsed.PRIME_PORT,
  };
}
