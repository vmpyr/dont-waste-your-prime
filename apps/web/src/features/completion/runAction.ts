// Non-hook equivalent of useMutationAction for command/global handlers
// (shortcuts, cross-feature triggers) that run outside a React component.
import { newId, type EndpointDefinition, type EndpointOutput } from '@prime/contracts';
import {
  getAction,
  useActions,
  type ActionHandle,
  type ActionInput,
} from '../../api/actions.ts';
import { enqueue, registerCallbacks, type OutboxItem } from '../../api/outbox.ts';
import { queryClient } from '../../app/queryClient.ts';
import { useToasts } from '../../state/toasts.ts';
import { useUndo } from '../../state/undo.ts';

/** Typed run for a `defineAction` handle; the string form is kept for legacy callers. */
export function runAction<E extends EndpointDefinition>(handle: ActionHandle<E>, input: ActionInput<E>): void;
export function runAction(name: string, input: Record<string, unknown>): void;
export function runAction(nameOrHandle: string | ActionHandle, input: Record<string, unknown>): void {
  const name = typeof nameOrHandle === 'string' ? nameOrHandle : nameOrHandle.name;
  const def = getAction(name);
  if (!def) {
    throw new Error(`Unknown mutation action: ${name}`);
  }
  if (def.offline === false && !navigator.onLine) {
    useToasts.getState().show({ variant: 'warning', message: 'actions.needsConnection', duration: 6000 });
    return;
  }

  const mutationId = newId();
  useActions.setState((s) => ({ pending: { ...s.pending, [name]: (s.pending[name] ?? 0) + 1 } }));

  def.optimistic?.(queryClient, input as ActionInput<EndpointDefinition>);

  if (def.inverse) {
    const inverse = def.inverse;
    useUndo.getState().push({
      label: def.labelKey ?? 'actions.undo',
      inverse: () => inverse(queryClient, input as ActionInput<EndpointDefinition>),
    });
  }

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
      useActions.setState((s) => ({
        pending: { ...s.pending, [name]: Math.max(0, (s.pending[name] ?? 1) - 1) },
      }));
    },
    rollback: () => {
      def.rollback?.(queryClient, input as ActionInput<EndpointDefinition>);
      useToasts.getState().show({ variant: 'danger', message: 'actions.couldNotSave', duration: 8000 });
      useActions.setState((s) => ({
        pending: { ...s.pending, [name]: Math.max(0, (s.pending[name] ?? 1) - 1) },
      }));
    },
  });

  void enqueue(item);
}