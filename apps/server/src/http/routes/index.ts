import type { Hono } from 'hono';
import type { Deps } from '../../services/context.ts';
import { registerInstance } from './instance.ts';
import { registerAuth } from './auth.ts';
import { registerAdmin } from './admin.ts';
import { registerStream } from './stream.ts';

/**
 * Route registry. Each module exports `register<X>(app, deps)`. Other WPs add
 * one import + one entry below to mount their route group without touching
 * `app.ts`.
 */
export type RouteModule = (api: Hono, deps: Deps) => void;

export const routeModules: RouteModule[] = [
  registerInstance,
  registerAuth,
  registerAdmin,
  registerStream,
];