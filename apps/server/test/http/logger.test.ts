import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import type { Config } from '../../src/config.ts';
import { createLogger } from '../../src/logger.ts';
import { redactRequestUrl } from '../../src/http/middleware/logger.ts';

describe('request url redaction', () => {
  it('redacts ICS feed tokens', () => {
    expect(redactRequestUrl('/ics/abc123XYZ.ics', '')).toBe('/ics/[redacted].ics');
  });

  it('redacts api invite and reset tokens', () => {
    expect(redactRequestUrl('/api/v1/auth/invite/sometoken', '')).toBe(
      '/api/v1/auth/invite/[redacted]',
    );
    expect(redactRequestUrl('/api/v1/auth/reset/sometoken', '')).toBe(
      '/api/v1/auth/reset/[redacted]',
    );
  });

  it('redacts SPA invite and reset page tokens', () => {
    expect(redactRequestUrl('/invite/sometoken', '')).toBe('/invite/[redacted]');
    expect(redactRequestUrl('/reset/sometoken', '')).toBe('/reset/[redacted]');
  });

  it('redacts t= / token= / key= query params but keeps the rest', () => {
    expect(redactRequestUrl('/api/v1/notify/action', 't=abc.def')).toBe(
      '/api/v1/notify/action?t=[redacted]',
    );
    expect(redactRequestUrl('/x', 't=a&page=2')).toBe('/x?t=[redacted]&page=2');
    expect(redactRequestUrl('/x', 'token=abc&key=xyz&page=2')).toBe(
      '/x?token=[redacted]&key=[redacted]&page=2',
    );
  });

  it('leaves benign paths untouched', () => {
    expect(redactRequestUrl('/api/v1/tasks', 'view=unscheduled')).toBe(
      '/api/v1/tasks?view=unscheduled',
    );
    expect(redactRequestUrl('/ics', '')).toBe('/ics');
  });
});

describe('pino header redaction', () => {
  it('censores authorization and cookie values in log payloads', async () => {
    const lines: Record<string, unknown>[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _enc, cb) {
        lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
        cb();
      },
    });
    const config: Config = {
      nodeEnv: 'test',
      port: 0,
      dataDir: '/tmp',
      databaseUrl: 'sqlite::memory:',
      publicUrl: 'http://localhost:8080',
      trustProxy: false,
      logLevel: 'info',
      sourceUrl: 'https://example.com',
      notifyAllowPrivate: false,
      PRIME_PORT: 0,
    };
    const logger = createLogger(config, destination);
    logger.info(
      { req: { headers: { authorization: 'Bearer topsecret', cookie: 'sid=abc123' } } },
      'inbound',
    );
    logger.info({ req: { headers: { 'x-api-key': 'other' } } }, 'inbound');
    const text = JSON.stringify(lines);
    expect(text).toContain('[redacted]');
    expect(text).not.toContain('topsecret');
    expect(text).not.toContain('abc123');
  });
});
