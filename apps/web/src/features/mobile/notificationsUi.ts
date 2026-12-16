// Mobile notifications sheet open state (shared by the app-bar bell, the
// More tab row and the sheet itself).
import { create } from 'zustand';

interface NotificationsUiState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useNotificationsUi = create<NotificationsUiState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));
