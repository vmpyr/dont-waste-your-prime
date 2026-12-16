// Block size/state class derivation. Pure — unit-tested.
import type { GridItem } from '../data.ts';

export type BlockSize = 'blk--compact' | 'blk--short' | 'blk--normal' | 'blk--full';

/** Size class by duration (minutes): compact <30 · short 30–44 · normal 45–89 · full ≥90. */
export function sizeClass(durationMin: number): BlockSize {
  if (durationMin < 30) return 'blk--compact';
  if (durationMin < 45) return 'blk--short';
  if (durationMin < 90) return 'blk--normal';
  return 'blk--full';
}

/** State classes derived from the item + render flags. */
export function stateClasses(
  item: GridItem,
  flags: { selected?: boolean; dragging?: boolean; ghost?: boolean; conflict?: boolean } = {},
): string[] {
  const out: string[] = [];
  if (item.status === 'done') out.push('is-done');
  if (item.status === 'skipped') out.push('is-skipped');
  if (item.status === 'in_progress') out.push('is-progress');
  if (item.missed) out.push('is-missed');
  if (flags.selected) out.push('is-selected');
  if (flags.dragging) out.push('is-dragging');
  if (flags.ghost) out.push('is-ghost');
  if (flags.conflict) out.push('is-conflict');
  return out;
}

/** Type classes: event / free / project / night / busy-hidden. */
export function typeClasses(item: GridItem, night = false): string[] {
  const out: string[] = [];
  if (item.type === 'event') {
    out.push('blk--event');
    if (!item.busy) out.push('blk--free');
  }
  if (item.projectColor) out.push('blk--project');
  if (item.nightPlaced || night) out.push('blk--night');
  return out;
}

/** Full class list for a block button. */
export function blockClasses(
  item: GridItem,
  flags: {
    selected?: boolean;
    dragging?: boolean;
    ghost?: boolean;
    conflict?: boolean;
    night?: boolean;
  } = {},
): string[] {
  return [
    sizeClass(Math.max(1, Math.round((item.endAt - item.startAt) / 60000))),
    ...typeClasses(item, flags.night ?? false),
    ...stateClasses(item, flags),
  ];
}

/** Status word used in the aria-label. */
export function ariaStatus(item: GridItem): string | null {
  if (item.status === 'done') return 'done';
  if (item.status === 'skipped') return 'skipped';
  if (item.status === 'in_progress') return 'in progress';
  if (item.missed) return 'missed';
  return null;
}
