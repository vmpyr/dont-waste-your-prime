import { pino, type Logger } from 'pino';
import type { Config } from './config.ts';

/** Root logger; level from `config.logLevel`. */
export function createLogger(config: Config): Logger {
  return pino({ level: config.logLevel, base: undefined });
}