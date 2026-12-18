import { describe, expect, it } from 'vitest';
import { SOURCE_URL, VERSION, loadConfig } from '../src/config.ts';

describe('loadConfig', () => {
  it('applies defaults and derives the sqlite databaseUrl', () => {
    const cfg = loadConfig({});
    expect(cfg.port).toBe(8080);
    expect(cfg.dataDir).toBe('/data');
    expect(cfg.databaseUrl).toBe('sqlite:/data/prime.db');
    expect(cfg.publicUrl).toBe('http://localhost:8080');
    expect(cfg.trustProxy).toBe(false);
    expect(cfg.logLevel).toBe('info');
    expect(cfg.nodeEnv).toBe('development');
    expect(cfg.sourceUrl).toBe(SOURCE_URL);
    expect(cfg.testNow).toBeUndefined();
    // Back-compat for older call sites.
    expect(cfg.PRIME_PORT).toBe(8080);
  });

  it('parses explicit env including trustProxy truthiness', () => {
    const cfg = loadConfig({
      PRIME_PORT: '9000',
      PRIME_DATA_DIR: '/tmp/prime',
      PRIME_DATABASE_URL: 'postgres://u:p@host:5432/db',
      PRIME_PUBLIC_URL: 'https://prime.example.com',
      PRIME_TRUST_PROXY: 'true',
      PRIME_LOG_LEVEL: 'debug',
      NODE_ENV: 'production',
    });
    expect(cfg.port).toBe(9000);
    expect(cfg.databaseUrl).toBe('postgres://u:p@host:5432/db');
    expect(cfg.trustProxy).toBe(true);
    expect(cfg.logLevel).toBe('debug');
    expect(cfg.nodeEnv).toBe('production');
  });

  it("treats non-'true' trust proxy values as false", () => {
    expect(loadConfig({ PRIME_TRUST_PROXY: 'false' }).trustProxy).toBe(false);
    expect(loadConfig({ PRIME_TRUST_PROXY: '0' }).trustProxy).toBe(false);
  });

  it('honors testNow only when NODE_ENV=test', () => {
    const iso = '2026-12-16T14:12:00Z';
    const frozen = loadConfig({ NODE_ENV: 'test', PRIME_TEST_NOW: iso });
    expect(frozen.nodeEnv).toBe('test');
    expect(frozen.testNow).toBe(Date.parse(iso));

    const ignored = loadConfig({ PRIME_TEST_NOW: iso });
    expect(ignored.testNow).toBeUndefined();
  });

  it('accepts secretKey', () => {
    const cfg = loadConfig({ PRIME_SECRET_KEY: 'c2VjcmV0' });
    expect(cfg.secretKey).toBe('c2VjcmV0');
  });

  it('exposes a semver VERSION', () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
