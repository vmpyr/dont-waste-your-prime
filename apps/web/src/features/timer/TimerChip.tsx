// Top-bar timer chip: pulsing dot, truncated title, mono elapsed, ■ stop.
// Registered into the `timerChip` slot; renders nothing when idle.
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Icon, Popover } from '../../ui/index.ts';
import { useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { useUi } from '../../state/ui.ts';
import { colorProps } from '../../lib/color.ts';
import { useTimerStore } from './store.ts';
import { useTimerState } from './useTimerState.ts';
import { formatElapsed } from './format.ts';
import { TimerPopover } from './TimerPopover.tsx';
import { runAction } from '../completion/runAction.ts';
import { stopTimerAction } from './actions.ts';

export function TimerChip() {
  const { data: timer } = useTimerState();
  const timerPopoverOpen = useUi((s) => s.timerPopoverOpen);
  const setTimerPopoverOpen = useUi((s) => s.setTimerPopoverOpen);

  const task = timer?.task ?? null;
  const entry = timer?.entry ?? null;
  if (!task || !entry) return null;

  return (
    <>
      <Popover
        open={timerPopoverOpen}
        onOpenChange={setTimerPopoverOpen}
        placement="bottom-end"
        trigger={
          <ChipBody
            spaceId={task.spaceId}
            title={task.title}
            entryStartAt={entry.startAt}
            onStop={() => runAction(stopTimerAction, { body: { notDone: true } })}
          />
        }
        content={<TimerPopover onClose={() => setTimerPopoverOpen(false)} />}
      />
      <TimerSwitchConfirm />
    </>
  );
}

function ChipBody({
  spaceId,
  title,
  entryStartAt,
  onStop,
}: {
  spaceId: string;
  title: string;
  entryStartAt: number;
  onStop: () => void;
}) {
  const { t } = useTranslation('timer');
  const { data: spaces } = useSpaces();
  const now = useNow(1000);

  const spaceColor = colorProps(spaces?.find((sp) => sp.id === spaceId)?.color ?? 'graphite');

  return (
    <span className="tm-chip">
      <button
        type="button"
        className={['timer-chip', spaceColor.className].filter(Boolean).join(' ')}
        style={spaceColor.style}
        aria-label={t('chipLabel', { title })}
      >
        <span className="timer-chip__dot" />
        <span className="timer-chip__title trunc">{title}</span>
        <span className="timer-chip__time">{formatElapsed(now - entryStartAt)}</span>
      </button>
      <button
        type="button"
        className="timer-chip__stop"
        aria-label={t('stop')}
        onClick={(e) => {
          e.stopPropagation();
          onStop();
        }}
      >
        <Icon name="square" />
      </button>
    </span>
  );
}

/** -switch confirm: "Stop 'X' and start 'Y'?" (time already logged is kept). */
export function TimerSwitchConfirm() {
  const { t } = useTranslation('timer');
  const pendingStart = useTimerStore((s) => s.pendingStart);
  const cancelSwitch = useTimerStore((s) => s.cancelSwitch);
  const confirmSwitch = useTimerStore((s) => s.confirmSwitch);
  const { data: timer } = useTimerState();

  if (!pendingStart) return null;
  const runningTitle = timer?.task?.title ?? '';

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && cancelSwitch()}
      title={t('switchTitle')}
      footer={
        <>
          <div style={{ flex: 1 }} />
          <Button variant="secondary" onClick={cancelSwitch}>
            {t('keepCurrent')}
          </Button>
          <Button variant="primary" onClick={confirmSwitch}>
            {t('switch')}
          </Button>
        </>
      }
    >
      {t('switchBody', { running: runningTitle, next: pendingStart.title })}
    </Dialog>
  );
}
