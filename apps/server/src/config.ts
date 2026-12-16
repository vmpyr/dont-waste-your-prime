import { z } from 'zod';

export const VERSION = '0.0.0';

const schema = z.object({
  PRIME_PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  PRIME_DATA_DIR: z.string().default('/data'),
  PRIME_LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  return schema.parse(env);
}
