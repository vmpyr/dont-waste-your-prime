// Optimistic mutation framework. Features register actions with
// `defineAction`, then call `useMutationAction(name).run(input)`.
import { create } from 'zustand';
import { newId, type EndpointDefinition, type QueryKeyRoot } from '@prime/contracts';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { enqueue, registerCallbacks, useOutbox, type OutboxItem } from './outbox.ts';
import { useUndo } from '../state/undo.ts';
import { useToasts } from '../state/toasts.ts';

export interface ActionDefinition<I = unknown, O = unknown> {
  name: string;
  endpoint: EndpointDefinition;
  /** Apply an optimistic patch to affected cached queries. */
  optimistic?: (queryClient: QueryClient, input: I) => void;
  /** Restore the cache to its pre-optimistic state. */
  rollback?: (queryClient: QueryClient, input: I) => void;
  /** Register an undo inverse (called by Ctrl/⌘Z). */
  inverse?: (queryClient: QueryClient, input: I) => Promise<void> | void;
  /** Query-key roots to invalidate after a server success. */
  invalidate?: QueryKeyRoot[];
  /** True when the action can run offline (default: true for writes). */
  offline?: boolean;
  /** Replace server response into the cache. */
  onSuccess?: (queryClient: QueryClient, data: O, input: I) => void;
  /** i18n label for the undo toast. */
  labelKey?: string;
}

const actions = new Map<string, ActionDefinition>();

export function defineAction(def: ActionDefinition): void {
  actions.set(def.name, def);
}

export function getAction(name: string): ActionDefinition | undefined {
  return actions.get(name);
}

/** Track pending count per action for UI spinners. */
interface ActionState {
  pending: Record<string, number>;
}
export const useActions = create<ActionState>(() => ({ pending: {} }));

function bump(name: string, delta: number): void {
  useActions.setState((s) => ({ pending: { ...s.pending, [name]: (s.pending[name] ?? 0) + delta } }));
}

export interface MutationHandle {
  run: (input: never) => void;
  isPending: boolean;
}

/** React hook exposing `run(input)` for a registered action. */
export function useMutationAction(name: string): MutationHandle {
  const queryClient = useQueryClient();
  const pendingCount = useActions((s) => s.pending[name] ?? 0);

  function run(input: never): void {
    const def = actions.get(name);
    if (!def) {
      throw new Error(`Unknown mutation action: ${name}`);
    }
    if (def.offline === false && !navigator.onLine) {
      useToasts.getState().show({ variant: 'warning', message: 'actions.needsConnection', duration: 6000 });
      return;
    }

    const mutationId = newId();
    bump(name, 1);

    // 1. Optimistic patch.
    def.optimistic?.(queryClient, input);

    // 2. Undo inverse.
    if (def.inverse) {
      const inverse = def.inverse;
      useUndo.getState().push({
        label: def.labelKey ?? 'actions.undo',
        inverse: () => inverse(queryClient, input),
      });
    }

    // 3. Enqueue to outbox.
    const item: OutboxItem = {
      mutationId,
      path: def.endpoint.path,
      method: def.endpoint.method,
      body: (input as { body?: Record<string, unknown> }).body as Record<string, unknown> | undefined,
      params: (input as { params?: Record<string, unknown> }).params as Record<string, unknown> | undefined,
      query: (input as { query?: Record<string, unknown> }).query as Record<string, unknown> | undefined,
      baseVersion: (input as { baseVersion?: number }).baseVersion,
      createdAt: Date.now(),
      attempts: 0,
    };

    registerCallbacks(mutationId, {
      onSuccess: (data) => {
        def.onSuccess?.(queryClient, data as never, input);
        if (def.invalidate?.length) {
          for (const root of def.invalidate) queryClient.invalidateQueries({ queryKey: [root] });
        }
        bump(name, -1);
      },
      rollback: () => {
        def.rollback?.(queryClient, input);
        useToasts.getState().show({ variant: 'danger', message: 'actions.couldNotSave', duration: 8000 });
        bump(name, -1);
      },
    });

    void enqueue(item);
  }

  return { run, isPending: pendingCount > 0 };
}

export { useOutbox };