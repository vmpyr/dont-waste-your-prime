// Transient UI state. View/date/selected item live in URL, not here.
import { create } from 'zustand';

export type SidebarTab = 'unscheduled' | 'upcoming' | 'overdue';
export type DrawerKind = 'task' | 'event' | 'routine';

export interface DrawerState {
  kind: DrawerKind;
  id?: string;
  tab?: string;
}

interface UiState {
  sidebarOpen: boolean;
  sidebarTab: SidebarTab;
  drawer: DrawerState | null;
  /** Named popovers (e.g. 'completion', 'suggest') — one open at a time is the caller's job. */
  popovers: Record<string, boolean>;
  /** User override for night expansion; null follows the nightRender setting. */
  nightExpandedOverride: boolean | null;
  paletteOpen: boolean;
  quickAddOpen: boolean;
  timerPopoverOpen: boolean;

  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setSidebarTab: (tab: SidebarTab) => void;
  openDrawer: (drawer: DrawerState) => void;
  closeDrawer: () => void;
  setPopover: (name: string, open: boolean) => void;
  toggleNight: (defaultExpanded?: boolean) => void;
  setNightExpandedOverride: (v: boolean | null) => void;
  setPaletteOpen: (open: boolean) => void;
  setQuickAddOpen: (open: boolean) => void;
  setTimerPopoverOpen: (open: boolean) => void;
}

export const useUi = create<UiState>((set) => ({
  sidebarOpen: true,
  sidebarTab: 'unscheduled',
  drawer: null,
  popovers: {},
  nightExpandedOverride: null,
  paletteOpen: false,
  quickAddOpen: false,
  timerPopoverOpen: false,

  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarTab: (sidebarTab) => set({ sidebarTab }),
  openDrawer: (drawer) => set({ drawer }),
  closeDrawer: () => set({ drawer: null }),
  setPopover: (name, open) =>
    set((s) => ({ popovers: { ...s.popovers, [name]: open } })),
  toggleNight: (defaultExpanded = false) =>
    set((s) => ({
      nightExpandedOverride: !(s.nightExpandedOverride ?? defaultExpanded),
    })),
  setNightExpandedOverride: (nightExpandedOverride) => set({ nightExpandedOverride }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setQuickAddOpen: (quickAddOpen) => set({ quickAddOpen }),
  setTimerPopoverOpen: (timerPopoverOpen) => set({ timerPopoverOpen }),
}));