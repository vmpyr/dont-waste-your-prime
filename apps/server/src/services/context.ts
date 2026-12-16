import type { Kysely } from 'kysely';
import type { Logger } from 'pino';
import type { Config } from '../config.ts';
import type { Clock } from '../clock.ts';
import type { DerivedKeys } from '../crypto/secret.ts';
import type { Backend } from '../db/dialect.ts';
import type { Database } from '../db/schema.ts';
import type { EventBus } from '../events/bus.ts';
import { repos, systemRepos, type Repos, type SystemRepos } from '../repos/index.ts';

/**
 * Everything a server side-effect needs. Built per request (and shared across
 * statements) by the HTTP layer; `db` is the root executor so multi-statement
 * mutations run inside `db.transaction()`.
 */
export interface ServiceCtx {
  userId: string;
  clock: Clock;
  db: Kysely<Database>;
  repos: Repos;
  /** Unscoped system stores (instance_kv, users, sessions, …). */
  sys: SystemRepos;
  bus: EventBus;
  logger: Logger;
  config: Config;
  hooks: Hooks;
}

/**
 * Cross-cutting hook registry. Other WPs wire these in `deps.hooks` so e.g.
 * user creation can seed default settings/spaces without editing auth code.
 */
export interface Hooks {
  /** After a user is created (setup / register / invite accept). */
  onUserCreated?: (ctx: ServiceCtx) => void | Promise<void>;
  /** After settings change. */
  onSettingsChanged?: (ctx: ServiceCtx) => void | Promise<void>;
  /** After a task mutation that may invalidate dependents. */
  onTaskChanged?: (ctx: ServiceCtx, taskId: string) => void | Promise<void>;
}

/** Runtime dependencies handed to `createApp` and every route module. */
export interface Deps {
  config: Config;
  db: Kysely<Database>;
  backend: Backend;
  /** sqlite path / pg host+db (no credentials). */
  location: string;
  clock: Clock;
  logger: Logger;
  bus: EventBus;
  keys: DerivedKeys;
  hooks?: Partial<Hooks>;
}

/** Build the per-request service context for an authenticated user. */
export function makeServiceCtx(deps: Deps, userId: string): ServiceCtx {
  return {
    userId,
    clock: deps.clock,
    db: deps.db,
    repos: repos({ db: deps.db, userId }),
    sys: systemRepos(deps.db),
    bus: deps.bus,
    logger: deps.logger,
    config: deps.config,
    hooks: deps.hooks ?? {},
  };
}

export type { Repos, SystemRepos } from '../repos/index.ts';
export type { Database } from '../db/schema.ts';
export type { Backend } from '../db/dialect.ts';