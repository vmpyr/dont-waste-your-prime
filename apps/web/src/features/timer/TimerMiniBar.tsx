// Mobile timer mini-bar: title, elapsed, ■.
import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/index.ts';
import { useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { useTimerState } from './useTimerState.ts';
import { formatElapsed } from './format.ts';
import { runAction } from '../completion/runAction.ts';
import { stopTimerAction } from './actions.ts';

export function TimerMiniBar() {
  const { t } = useTranslation('timer');
  const { data: timer } = useTimerState();
  const { data: spaces } = useSpaces();
  const now = useNow(1000);

  const task = timer?.task;
  const entry = timer?.entry;
  if (!task || !entry) return null;

  const spaceColor = spaces?.find((sp) => sp.id === task.spaceId)?.color ?? 'graphite';

  return (
    <div className={`tm-minibar c-${spaceColor}`}>
      <span className="tm-minibar__dot" />
      <span className="tm-minibar__title trunc">{task.title}</span>
      <span className="tm-minibar__time">{formatElapsed(now - entry.startAt)}</span>
      <button
        type="button"
        className="tm-minibar__stop"
        aria-label={t('stop')}
        onClick={() => runAction(stopTimerAction, { body: { notDone: true } })}
      >
        <Icon name="square" />
      </button>
    </div>
  );
}
