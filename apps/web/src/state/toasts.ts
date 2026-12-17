// Toast host state: inverse-surface toasts, ≤2 actions, stack max 3.
// Auto-dismiss timers live here, one per toast, so adding or dismissing a
// toast never restarts the countdown of the others.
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
  show: (toast: Omit<Toast, 'id' | 'duration'> & { duration?: number }) => string;
  dismiss: (id: string) => void;
}

/** Pending auto-dismiss handles, keyed by toast id. */
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Fallback auto-dismiss when a toast does not declare a duration. */
const DEFAULT_DURATION = 4500;

export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  show: (toast) => {
    const id = newId();
    const duration =
      toast.duration === 0 ? 0 : typeof toast.duration === 'number' && toast.duration > 0 ? toast.duration : DEFAULT_DURATION;
    set((state) => {
      const next = [...state.toasts, { ...toast, duration, id }].slice(-3);
      // Stop the countdown of any toast evicted by the stack cap.
      for (const evicted of state.toasts) {
        if (next.some((n) => n.id === evicted.id)) continue;
        const handle = timers.get(evicted.id);
        if (handle) {
          clearTimeout(handle);
          timers.delete(evicted.id);
        }
      }
      return { toasts: next };
    });
    if (duration > 0) {
      const handle = setTimeout(() => {
        timers.delete(id);
        useToasts.getState().dismiss(id);
      }, duration);
      timers.set(id, handle);
    }
    return id;
  },
  dismiss: (id) => {
    const handle = timers.get(id);
    if (handle) {
      clearTimeout(handle);
      timers.delete(id);
    }
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
}));

/** Auto-dismiss helper kept for compatibility; `show` now owns the timers. */
export function dismissAfter(id: string, ms: number): void {
  setTimeout(() => {
    const current = useToasts.getState().toasts.find((t) => t.id === id);
    if (current) useToasts.getState().dismiss(id);
  }, ms);
}