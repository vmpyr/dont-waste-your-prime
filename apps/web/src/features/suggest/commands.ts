// Scheduling commands: P = plan week, S = suggest for the selected task, plus
// a palette-only "Plan day". The URL keeps plan=<scope> as the source of truth.
import { registerCommand } from '../../app/commands.ts';
import { router } from '../../app/router.tsx';
import { useSelection } from '../../state/selection.ts';
import { openSuggest } from './store.ts';

export type PlanScope = 'day' | 'week';

/** Navigate to /calendar with plan=<scope> (starts review mode). */
export function openPlan(scope: PlanScope): void {
  const search = router.state.location.search as Record<string, unknown>;
  void router.navigate({ to: '/calendar', search: { ...search, plan: scope } });
}

/** Clear the plan= param (cancel / accept). */
export function clearPlanParam(): void {
  const search = router.state.location.search as Record<string, unknown>;
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(search)) {
    if (v !== undefined) next[k] = v;
  }
  void router.navigate({ to: '/calendar', search: { ...next, plan: undefined } });
}

function selectedTaskId(): string | null {
  const sel = useSelection.getState().selection;
  return sel?.kind === 'task' ? sel.id : null;
}

export function registerCommands(): void {
  registerCommand({
    id: 'plan.week',
    labelKey: 'suggest:command.planWeek',
    shortcut: 'p',
    group: 'plan',
    scope: 'global',
    handler: () => openPlan('week'),
  });

  registerCommand({
    id: 'plan.day',
    labelKey: 'suggest:command.planDay',
    group: 'plan',
    scope: 'global',
    handler: () => openPlan('day'),
  });

  registerCommand({
    id: 'suggest.selected',
    labelKey: 'suggest:command.suggest',
    shortcut: 's',
    group: 'plan',
    scope: 'global',
    handler: () => {
      const id = selectedTaskId();
      if (id) openSuggest(id);
    },
  });
}
