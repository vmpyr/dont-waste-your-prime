import { DEFAULT_SETTINGS, UserSettingsSchema, type UserSettings, type UserSettingsPatch } from '@prime/contracts';
import type { ServiceCtx } from '../context.ts';
import { itemHooks } from '../hooks/index.ts';
import { lww, type Mut } from '../mut.ts';
import { repos } from '../../repos/index.ts';
import { rematerializeFutureOccurrences } from '../routines/rematerialize.ts';
import { randomToken } from '../../crypto/tokens.ts';

export async function getSettings(ctx: ServiceCtx): Promise<UserSettings> {
  return ctx.repos.settings.get();
}

export async function patchSettings(
  ctx: ServiceCtx,
  patch: UserSettingsPatch,
  baseVersion: number | undefined,
): Promise<Mut<UserSettings>> {
  const meta = await ctx.repos.settings.getWithMeta();
  const prev: UserSettings = meta?.settings ?? UserSettingsSchema.parse({});
  const currentVersion = meta?.version ?? 0;
  const next: UserSettings = UserSettingsSchema.parse({ ...prev, ...patch });
  // Explicit locale choices drive server-side week computations too.
  if (patch.weekStart != null) next.resolvedLocale.weekStart = patch.weekStart;
  if (patch.hour12 != null) next.resolvedLocale.hour12 = patch.hour12;

  let rematerialized: string[] = [];
  await ctx.db.transaction().execute(async (trx) => {
    const r = repos({ db: trx, userId: ctx.userId });
    await r.settings.update(next);
    // Timezone change recomputes future routine occurrence instants.
    if (prev.timezone !== next.timezone) {
      rematerialized = await rematerializeFutureOccurrences(ctx, trx, prev.timezone, next.timezone);
    }
  });

  await itemHooks.onSettingsChanged(ctx, { prev, next });
  for (const id of rematerialized) {
    await itemHooks.onItemChanged(ctx, { ref: { kind: 'task', id }, oldIntervals: [], newIntervals: [] });
  }
  return lww(baseVersion, currentVersion, next);
}

export async function rotateIcsAllToken(ctx: ServiceCtx, baseVersion: number | undefined): Promise<Mut<{ icsToken: string }>> {
  const meta = await ctx.repos.settings.getWithMeta();
  const prev: UserSettings = meta?.settings ?? DEFAULT_SETTINGS;
  const token = randomToken(32);
  const next: UserSettings = UserSettingsSchema.parse({ ...prev, icsAllToken: token });
  await ctx.repos.settings.update(next);
  await itemHooks.onSettingsChanged(ctx, { prev, next });
  return lww(baseVersion, meta?.version ?? 0, { icsToken: token });
}
