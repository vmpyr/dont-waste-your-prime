// Optimistic mutation framework. Features register actions with
// `defineAction`, then call `useAction(handle).run(input)` — or the legacy
// `useMutationAction(name)` for name-based lookups.
import { create } from 'zustand';
import {
  newId,
  type EndpointDefinition,
  type EndpointInput,
  type EndpointOutput,
  type QueryKeyRoot,
} from '@prime/contracts';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { enqueue, registerCallbacks, useOutbox, type OutboxCallbacks, type OutboxItem } from './outbox.ts';
import { flushPersistedCache } from './persist.ts';
import { useUndo } from '../state/undo.ts';
import { useToasts } from '../state/toasts.ts';

/** Input accepted by `run`: the endpoint's parts (fields optional) plus any
 *  action-specific extras (snapshot/taskId/spaceId consumed by callbacks). */
export type ActionInput<E extends EndpointDefinition> = {
  [K in keyof EndpointInput<E>]?: Partial<EndpointInput<E>[K]>;
} & Record<string, unknown>;

export interface ActionDefinition<E extends EndpointDefinition = EndpointDefinition> {
  name: string;
  endpoint: E;
  /** Apply an optimistic patch to affected cached queries. */
  optimistic?: (queryClient: QueryClient, input: ActionInput<E>) => void;
  /** Restore the cache to its pre-optimistic state. */
  rollback?: (queryClient: QueryClient, input: ActionInput<E>) => void;
  /** Register an undo inverse (called by Ctrl/⌘Z). */
  inverse?: (queryClient: QueryClient, input: ActionInput<E>) => Promise<void> | void;
  /** Query-key roots to invalidate after a server success. */
  invalidate?: QueryKeyRoot[];
  /** True when the action can run offline (default: true for writes). */
  offline?: boolean;
  /** Replace server response into the cache. */
  onSuccess?: (queryClient: QueryClient, data: EndpointOutput<E>, input: ActionInput<E>) => void;
  /** i18n label for the undo toast. */
  labelKey?: string;
}

/** Typed handle returned by `defineAction`; pass to `useAction(handle)`. */
export interface ActionHandle<E extends EndpointDefinition = EndpointDefinition> {
  name: string;
  endpoint: E;
}

const actions = new Map<string, ActionDefinition>();

/** Register an action. Returns a typed handle carrying the endpoint type. */
export function defineAction<E extends EndpointDefinition>(def: ActionDefinition<E>): ActionHandle<E> {
  actions.set(def.name, def);
  return { name: def.name, endpoint: def.endpoint };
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

/** Shared run pipeline: optimistic patch → undo inverse → outbox enqueue.
 *  Returns the mutation id so callers can watch success/rollback. */
function executeAction(queryClient: QueryClient, name: string, input: Record<string, unknown>): string {
  const def = actions.get(name);
  if (!def) {
    throw new Error(`Unknown mutation action: ${name}`);
  }
  if (def.offline === false && !navigator.onLine) {
    useToasts.getState().show({ variant: 'warning', message: 'actions.needsConnection', duration: 6000 });
    return '';
  }

  const mutationId = newId();
  bump(name, 1);

  // Optional per-call callbacks (e.g. close a drawer only on success).
  const callbacks = (input as { __callbacks?: OutboxCallbacks }).__callbacks;

  // 1. Optimistic patch.
  def.optimistic?.(queryClient, input as ActionInput<EndpointDefinition>);

  // 2. Undo inverse.
  if (def.inverse) {
    const inverse = def.inverse;
    useUndo.getState().push({
      label: def.labelKey ?? 'actions.undo',
      inverse: () => inverse(queryClient, input as ActionInput<EndpointDefinition>),
    });
  }

  // 3. Enqueue to outbox.
  const item: OutboxItem = {
    mutationId,
    path: def.endpoint.path,
    method: def.endpoint.method,
    body: (input as { body?: Record<string, unknown> }).body,
    params: (input as { params?: Record<string, unknown> }).params,
    query: (input as { query?: Record<string, unknown> }).query,
    baseVersion: (input as { baseVersion?: number }).baseVersion,
    createdAt: Date.now(),
    attempts: 0,
  };

  registerCallbacks(mutationId, {
    onSuccess: (data) => {
      def.onSuccess?.(queryClient, data as EndpointOutput<EndpointDefinition>, input as ActionInput<EndpointDefinition>);
      if (def.invalidate?.length) {
        for (const root of def.invalidate) queryClient.invalidateQueries({ queryKey: [root] });
      }
      bump(name, -1);
      callbacks?.onSuccess?.(data, item);
    },
    rollback: (reason) => {
      def.rollback?.(queryClient, input as ActionInput<EndpointDefinition>);
      if (def.invalidate?.length) {
        for (const root of def.invalidate) queryClient.invalidateQueries({ queryKey: [root] });
      }
      // Specific warning toasts (conflict / deleted) are already shown by outbox.ts.
      if (!reason || reason === 'error') {
        useToasts.getState().show({ variant: 'danger', message: 'actions.couldNotSave', duration: 8000 });
      }
      bump(name, -1);
      callbacks?.rollback?.(reason);
    },
  });

  void enqueue(item);
  // Persist the optimistic patch immediately so an offline reload right after
  // preserves it (instead of waiting for TanStack's 1000ms throttle).
  void flushPersistedCache(queryClient);
  return mutationId;
}

export interface MutationHandle {
  run: (input: never) => string;
  isPending: boolean;
}

/** React hook exposing `run(input)` for an action registered under `name`. */
export function useMutationAction(name: string): MutationHandle {
  const queryClient = useQueryClient();
  const pendingCount = useActions((s) => s.pending[name] ?? 0);
  return {
    run: (input: never) => executeAction(queryClient, name, input),
    isPending: pendingCount > 0,
  };
}

/** Typed hook: `run(input)` is checked against the action's endpoint parts. */
export function useAction<E extends EndpointDefinition>(handle: ActionHandle<E>): {
  run: (input: ActionInput<E>) => string;
  isPending: boolean;
} {
  const queryClient = useQueryClient();
  const pendingCount = useActions((s) => s.pending[handle.name] ?? 0);
  return {
    run: (input: ActionInput<E>) => executeAction(queryClient, handle.name, input),
    isPending: pendingCount > 0,
  };
}

export { useOutbox };