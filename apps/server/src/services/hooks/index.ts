import type { Interval, ReminderItemRef, UserSettings } from '@prime/contracts';
import type { ServiceCtx } from '../context.ts';

/**
 * Cross-service hook registry. Subscribers self-register at module import
 * time (their modules are pulled in by the route registry), so an empty
 * registry simply no-ops.
 */
export interface ItemChange {
  ref: ReminderItemRef;
  oldIntervals: Interval[];
  newIntervals: Interval[];
}

export interface SettingsChange {
  prev: UserSettings;
  next: UserSettings;
}

export type ItemHook = (ctx: ServiceCtx, change: ItemChange) => Promise<void> | void;
export type SettingsHook = (ctx: ServiceCtx, change: SettingsChange) => Promise<void> | void;
export type UserCreatedHook = (ctx: ServiceCtx) => Promise<void> | void;

const itemSubs: ItemHook[] = [];
const settingsSubs: SettingsHook[] = [];
const userCreatedSubs: UserCreatedHook[] = [];

/** Reminders recompute/cancel and reports-stale services subscribe here. */
export function registerItemHook(hook: ItemHook): void {
  itemSubs.push(hook);
}

/** Subscribers recompute reminder instances after a TZ/boundaries change. */
export function registerSettingsHook(hook: SettingsHook): void {
  settingsSubs.push(hook);
}

/** Anyone seeding per-user data on signup subscribes here. */
export function registerUserCreatedHook(hook: UserCreatedHook): void {
  userCreatedSubs.push(hook);
}

export const itemHooks = {
  async onItemChanged(ctx: ServiceCtx, change: ItemChange): Promise<void> {
    for (const hook of itemSubs) await hook(ctx, change);
  },
  async onSettingsChanged(ctx: ServiceCtx, change: SettingsChange): Promise<void> {
    for (const hook of settingsSubs) await hook(ctx, change);
  },
  async onUserCreated(ctx: ServiceCtx): Promise<void> {
    for (const hook of userCreatedSubs) await hook(ctx);
  },
};
