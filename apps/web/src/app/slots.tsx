// Shell extension slots (app/slots.tsx). Features plug into the
// shell (sidebar, timer chip, notifications, drawer) without editing AppShell.
import type { ReactNode } from 'react';

export type SlotName = 'sidebar' | 'timerChip' | 'notifications' | 'drawer';

const slots = new Map<SlotName, ReactNode>();

/** Register an element to render in a shell slot. Call at module import. */
export function registerSlot(name: SlotName, element: ReactNode): void {
  slots.set(name, element);
}

/** Render the registered element for a slot, or null when unset. */
export function Slot({ name }: { name: SlotName }) {
  return <>{slots.get(name) ?? null}</>;
}

export function hasSlot(name: SlotName): boolean {
  return slots.has(name);
}