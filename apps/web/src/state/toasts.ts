// Toast host state: inverse-surface toasts, ≤2 actions, stack max 3.
import { create } from 'zustand';
import { newId } from '@prime/contracts';

export type ToastVariant = 'default' | 'success' | 'warning' | 'danger';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: string;
  variant: ToastVariant;
  icon?: string;
  message: string;
  actions?: ToastAction[];
  /** Auto-dismiss ms (undo toasts 8s, others 6s); 0 = sticky. */
  duration: number;
}

interface ToastState {
  toasts: Toast[];
  show: (toast: Omit<Toast, 'id'>) => string;
  dismiss: (id: string) => void;
}

export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  show: (toast) => {
    const id = newId();
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }].slice(-3) }));
    return id;
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

/** Auto-dismiss helper used by the toast host; schedules a dismiss. */
export function dismissAfter(id: string, ms: number): void {
  setTimeout(() => {
    const current = useToasts.getState().toasts.find((t) => t.id === id);
    if (current) useToasts.getState().dismiss(id);
  }, ms);
}