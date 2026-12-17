import type { Context, Hono } from 'hono';
import { setCookie, deleteCookie } from 'hono/cookie';
import {
  setup as setupEp,
  login as loginEp,
  logout as logoutEp,
  me as meEp,
  patchMe as patchMeEp,
  register as registerEp,
  inviteInfo as inviteInfoEp,
  acceptInvite as acceptInviteEp,
  resetInfo as resetInfoEp,
  resetPassword as resetPasswordEp,
  changePassword as changePasswordEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { registerEndpoint } from '../registerEndpoint.ts';
import { clientIp } from '../middleware/auth.ts';
import { ensureSetupToken } from '../../services/auth/setupToken.ts';
import * as auth from '../../services/auth/authService.ts';

const SESSION_COOKIE = 'prime_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function setSessionCookie(c: Context, deps: Deps, token: string): void {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: deps.config.publicUrl.startsWith('https'),
    maxAge: SESSION_TTL_MS / 1000,
  });
}

function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

export function registerAuth(api: Hono, deps: Deps): void {
  // Boot-time provisioning: log/register the setup code while setup is pending.
  ensureSetupToken(deps).catch((err: unknown) => {
    deps.logger.error({ err }, 'setup token provisioning failed');
  });

  registerEndpoint(api, deps, setupEp, async (_ctx, c, input) => {
    const result = await auth.setup(deps, clientIp(c), input.body, c.req.header('user-agent'));
    setSessionCookie(c, deps, result.token);
    return result.me;
  });

  registerEndpoint(api, deps, loginEp, async (_ctx, c, input) => {
    const result = await auth.login(
      deps,
      clientIp(c),
      input.body.email,
      input.body.password,
      c.req.header('user-agent'),
    );
    setSessionCookie(c, deps, result.token);
    return result.me;
  });

  registerEndpoint(api, deps, logoutEp, async (_ctx, c) => {
    const sessionId = c.get('sessionId') as string | undefined;
    await auth.logout(deps, sessionId);
    clearSessionCookie(c);
    return { ok: true as const };
  });

  registerEndpoint(api, deps, meEp, async (ctx) => auth.meOf(deps, ctx.userId));

  registerEndpoint(api, deps, patchMeEp, async (ctx, _c, input) => auth.patchMe(deps, ctx.userId, input.body));

  registerEndpoint(api, deps, registerEp, async (_ctx, c, input) => {
    const result = await auth.register(deps, clientIp(c), input.body, c.req.header('user-agent'));
    setSessionCookie(c, deps, result.token);
    return result.me;
  });

  registerEndpoint(api, deps, inviteInfoEp, async (_ctx, _c, input) =>
    auth.inviteInfo(deps, input.params.token),
  );

  registerEndpoint(api, deps, acceptInviteEp, async (_ctx, c, input) => {
    const result = await auth.acceptInvite(
      deps,
      clientIp(c),
      input.params.token,
      input.body,
      c.req.header('user-agent'),
    );
    setSessionCookie(c, deps, result.token);
    return result.me;
  });

  registerEndpoint(api, deps, resetInfoEp, async (_ctx, _c, input) =>
    auth.resetInfo(deps, input.params.token),
  );

  registerEndpoint(api, deps, resetPasswordEp, async (_ctx, _c, input) => {
    await auth.resetPassword(deps, input.params.token, input.body.password);
    return { ok: true as const };
  });

  registerEndpoint(api, deps, changePasswordEp, async (ctx, c, input) => {
    const token = await auth.changePassword(deps, ctx.userId, input.body.current, input.body.next);
    setSessionCookie(c, deps, token);
    return { ok: true as const };
  });
}