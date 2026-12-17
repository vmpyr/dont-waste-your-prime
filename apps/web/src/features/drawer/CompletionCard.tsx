// Completion card (done/skipped): actuals + editable reason chip
// set. Chip set follows core `reflectionChipSet` — editable any time.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SKIP_REASONS,
  type ReflectionReason,
  type SkipReason,
  type TaskDTO,
  type TimeZone,
} from '@prime/contracts';
import { reflectionChipSet, type ReflectionChipSet } from '@prime/core/domain';
import { formatDuration, formatTime } from '@prime/core/format';
import { useAction } from '../../api/actions.ts';
import { reopenTaskAction } from '../../api/optimistic/tasks.ts';
import { patchTaskAction } from './actions.ts';
import { Icon } from '../../icons/sprite.tsx';
import { Button, Popover } from '../../ui/index.ts';

export interface CompletionCardProps {
  task: TaskDTO;
  tz: TimeZone;
  now: number;
}

export function CompletionCard({ task, tz }: CompletionCardProps) {
  const { t } = useTranslation('drawer');
  const patch = useAction(patchTaskAction);
  const reopen = useAction(reopenTaskAction);
  const [pickerOpen, setPickerOpen] = useState(false);

  const completion = task.completion;
  if (!completion) return null;

  const isSkipped = task.status === 'skipped';
  const planned = plannedMinutes(task);
  const deviation = planned > 0 ? (completion.durationMin - planned) / planned : 0;
  const chipSet = isSkipped ? null : reflectionChipSet(completion.durationMin, planned);
  const reasons = isSkipped ? SKIP_REASONS : chipSet ? chipSet.reasons : [];

  // Reflection edits go through patchTask's completion field (the server
  // validates reason unions and keeps startedAt/finishedAt as stored).
  const applyReason = (reason: string): void => {
    patch.run({
      params: { id: task.id },
      body: {
        baseVersion: task.version,
        completion: {
          reflectionReason: reason as ReflectionReason | SkipReason,
          reflectionText: completion.reflectionText ?? undefined,
        },
      },
    });
    setPickerOpen(false);
  }

  const chipLabel = completion.reflectionReason ? t(`reasons.${completion.reflectionReason}`) : '';

  return (
    <div className="card dr-comp">
      <div className="dr-comp__head">
        <span className="dr-comp__title">{t('completion.title')}</span>
      </div>
      <div className="dr-comp__rows">
        <div className="dr-comp__row">
          <span>{t('completion.finished')}</span>
          <span className="tnum">{completion.finishedAt != null ? formatTime(completion.finishedAt, tz) : '–'}</span>
        </div>
        <div className="dr-comp__row">
          <span>{t('completion.started')}</span>
          <span className="tnum">{completion.startedAt != null ? formatTime(completion.startedAt, tz) : '–'}</span>
        </div>
        <div className="dr-comp__row">
          <span>{t('completion.duration')}</span>
          <span className="tnum">{formatDuration(completion.durationMin)}</span>
        </div>
      </div>
      <div className="dr-comp__refl">
        <Popover
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          placement="bottom-start"
          trigger={
            <button
              type="button"
              className={['chip', 'chip--reason', completion.reflectionReason == null && 'is-empty'].filter(Boolean).join(' ')}
            >
              <Icon name="edit" />
              {chipLabel || t('completion.editReason')}
            </button>
          }
          content={
            <div className="chiprow" style={{ maxWidth: 240, flexWrap: 'wrap' }}>
              {reasons.map((reason) => (
                <button key={reason} type="button" className={['chip', 'chip--select', reason === completion.reflectionReason && 'is-active'].filter(Boolean).join(' ')} onClick={() => applyReason(reason)}>
                  {t(`reasons.${reason}`)}
                </button>
              ))}
            </div>
          }
        />
        <span className="fs-11 text-3">{t('completion.reflection')}</span>
      </div>
      {Math.abs(deviation) > 0.001 && !isSkipped && (
        <div className="dr-comp__foot">
          <Button variant="ghost" size="sm" onClick={() => reopen.run({ params: { id: task.id }, body: {} })}>
            <Icon name="undo" />
            {t('completion.undoCompletion')}
          </Button>
        </div>
      )}
    </div>
  );
}

export function plannedMinutes(task: TaskDTO): number {
  if (task.startAt != null && task.endAt != null) return Math.round((task.endAt - task.startAt) / 60000);
  return task.estimateMin;
}

/** Status-line suffix for done tasks: "1h 15m (+25%)". */
export function completionDeviationLabel(task: TaskDTO): string {
  const c = task.completion;
  if (!c) return '';
  const planned = plannedMinutes(task);
  const dev = planned > 0 ? (c.durationMin - planned) / planned : 0;
  const pct = Math.round(dev * 100);
  if (pct === 0) return '';
  return ` (${pct > 0 ? '+' : ''}${pct}%)`;
}

export type { ReflectionChipSet };
