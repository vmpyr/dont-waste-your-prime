// Expanded timer popover: elapsed, planned progress, Complete/Stop/Discard.
import { useTranslation } from 'react-i18next';
import { formatDuration, formatTime } from '@prime/core/format';
import { Button, IconButton, SpaceChip } from '../../ui/index.ts';
import { useMe, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { runAction } from '../completion/runAction.ts';
import { openCompletion } from '../completion/store.ts';
import { stopTimerAction, discardTimerAction } from './actions.ts';
import { useTimerState } from './useTimerState.ts';
import { formatElapsed } from './format.ts';

export function TimerPopover({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('timer');
  const { data: timer } = useTimerState();
  const { data: meData } = useMe();
  const { data: spaces } = useSpaces();
  const now = useNow(1000);

  const task = timer?.task;
  const entry = timer?.entry;
  if (!task || !entry) return null;

  const tz = meData?.settings.timezone ?? 'UTC';
  const space = spaces?.find((sp) => sp.id === task.spaceId);
  const project = space?.projects.find((p) => p.id === task.projectId) ?? null;

  const elapsed = now - entry.startAt;
  const plannedMin = Math.max(1, task.estimateMin);
  const plannedMs = plannedMin * 60000;
  const pct = Math.min(100, Math.round((elapsed / plannedMs) * 100));
  const over = elapsed > plannedMs;
  const overMin = Math.round((elapsed - plannedMs) / 60000);

  return (
    <div className="tm-pop">
      <div className="tm-pop__head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="tm-pop__title">{task.title}</div>
          <div className="tm-pop__meta">
            {space && (
              <SpaceChip color={space.color} projectColor={project?.color ?? null} name={space.name} project={project?.name ?? null} />
            )}
            <span>{t('started', { time: formatTime(entry.startAt, tz) })}</span>
          </div>
        </div>
        <IconButton icon="x" size="sm" label={t('close')} onClick={onClose} />
      </div>

      <div className="tm-pop__elapsed">{formatElapsed(elapsed)}</div>

      <div className="tm-prog__row">
        <span>{t('planned', { duration: formatDuration(plannedMin) })}</span>
        <span className={over ? 'is-over': ''}>
          {over ? t('overPlan', { min: overMin }): `${pct}%`}
        </span>
      </div>
      <div className={['tm-prog', over && 'tm-prog--over'].filter(Boolean).join(' ')} style={{ ['--p' as string]: `${pct}%` }}>
        <span className="tm-prog__fill" />
      </div>

      <div className="tm-pop__actions">
        <Button
          variant="primary"
          onClick={() => {
            openCompletion(task.id, undefined, { fromTimer: true });
            onClose();
          }}
        >
          {t('complete')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            runAction(stopTimerAction, { body: { notDone: true } });
            onClose();
          }}
        >
          {t('stopNotDone')}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            runAction(discardTimerAction, { body: {} });
            onClose();
          }}
        >
          {t('discard')}
        </Button>
      </div>
    </div>
  );
}
