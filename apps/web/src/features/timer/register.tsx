// Timer boot wiring: actions, top-bar chip slot, Space start/stop command.
import { registerCommand } from '../../app/commands.ts';
import { registerSlot } from '../../app/slots.tsx';
import { queryClient } from '../../app/queryClient.ts';
import type { TimerStateDTO } from '@prime/contracts';
import { useSelection } from '../../state/selection.ts';
import { runAction } from '../completion/runAction.ts';
import { stopTimerAction } from './actions.ts';
import { TimerChip } from './TimerChip.tsx';
import { startTimerFor } from './store.ts';

export function register(): void {
  registerSlot('timerChip', <TimerChip />);

  registerCommand({
    id: 'timer.start',
    labelKey: 'timer:command.start',
    shortcut: 'space',
    group: 'edit',
    scope: 'global',
    handler: () => toggleTimerForSelected(),
  });
}

function toggleTimerForSelected(): void {
  const selection = useSelection.getState().selection;
  if (!selection || selection.kind !== 'task') return;
  const timer = queryClient.getQueryData<TimerStateDTO>(['timer']);
  if (timer?.task && timer.entry && timer.task.id === selection.id) {
    runAction(stopTimerAction, { body: { notDone: true } });
    return;
  }
  startTimerFor(selection.id);
}
