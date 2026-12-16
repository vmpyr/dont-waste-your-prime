import type { Hono } from 'hono';
import { getInstance } from '@prime/contracts';
import { VERSION } from '../../config.ts';
import { systemRepos } from '../../repos/index.ts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerInstance(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, getInstance, async () => {
    const kv = systemRepos(deps.db).instanceKv;
    const [name, mode, setupDone, vapidPublicKey] = await Promise.all([
      kv.get('instance_name'),
      kv.get('registration_mode'),
      kv.get('setup_done'),
      kv.get('vapid_public'),
    ]);
    return {
      name: name ?? '',
      registrationMode: (mode as 'invite' | 'open' | 'closed') ?? 'invite',
      setupDone: setupDone === '1',
      version: VERSION,
      sourceUrl: deps.config.sourceUrl,
      vapidPublicKey,
    };
  });
}