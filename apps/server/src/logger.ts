import { pino, type Logger } from 'pino';
import type { Config } from './config.ts';

/** Root logger; level from `config.logLevel`. Headers with credentials never log. */
export function createLogger(config: Config, destination?: pino.DestinationStream): Logger {
  return pino(
    {
      level: config.logLevel,
      base: undefined,
      redact: {
        paths: [
          '*.authorization',
          '*.cookie',
          '*.headers.authorization',
          '*.headers.cookie',
          '*.req.headers.authorization',
          '*.req.headers.cookie',
          '*.res.headers["set-cookie"]',
          '*.set-cookie',
        ],
        censor: '[redacted]',
      },
    },
    destination,
  );
}
