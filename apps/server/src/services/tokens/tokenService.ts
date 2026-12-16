import type { ApiTokenDTO } from '@prime/contracts';
import { ApiError, newId } from '@prime/contracts';
import { generatePat } from '../../crypto/tokens.ts';
import type { ServiceCtx } from '../context.ts';

function toDto(t: {
  id: string;
  name: string;
  scope: 'read' | 'rw';
  prefix: string;
  createdAt: number;
  lastUsedAt: number | null;
}): ApiTokenDTO {
  return {
    id: t.id,
    name: t.name,
    scope: t.scope,
    prefix: t.prefix,
    createdAt: t.createdAt,
    lastUsedAt: t.lastUsedAt,
    revokedAt: null,
  };
}

/** `GET /tokens` — active PATs (revoked ones are gone from the list). */
export async function listTokens(ctx: ServiceCtx): Promise<ApiTokenDTO[]> {
  const rows = await ctx.sys.apiTokens.listByUser(ctx.userId);
  return rows.filter((r) => r.revokedAt == null).map(toDto);
}

/** `POST /tokens` — create a PAT; the full token is returned exactly once. */
export async function createToken(ctx: ServiceCtx, name: string, scope: 'read' | 'rw'): Promise<string> {
  const pat = generatePat();
  await ctx.sys.apiTokens.insert({
    id: newId(),
    userId: ctx.userId,
    name,
    scope,
    tokenHash: pat.tokenHash,
    prefix: pat.prefix,
  });
  return pat.token;
}

/** `DELETE /tokens/:id` — revoke (404 for another user's or unknown id). */
export async function deleteToken(ctx: ServiceCtx, id: string): Promise<void> {
  const rows = await ctx.sys.apiTokens.listByUser(ctx.userId);
  if (!rows.some((r) => r.id === id)) throw new ApiError('not_found', 'Token not found');
  await ctx.sys.apiTokens.revoke(id);
}
