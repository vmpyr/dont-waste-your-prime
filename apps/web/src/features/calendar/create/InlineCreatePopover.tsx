// Inline create popover: appears beside the drag-selection rectangle,
// never covering it. Creates a timed task or event via the calendar
// mutation actions with a client-generated id.
import { useState, type KeyboardEvent } from 'react';
import { FloatingPortal } from '@floating-ui/react';
import { addDays, formatDuration } from '@prime/core';
import type { SpaceDTO, TimeZone } from '@prime/contracts';
import { Icon, Segmented } from '../../../ui/index.ts';
import { useAction } from '../../../api/actions.ts';
import { calendarCreateTaskAction, calendarCreateEventAction } from '../actions.ts';
import { minutesToTime } from '../drag/snapping.ts';
import { useTranslation } from 'react-i18next';

export interface AnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Props {
  date: string;
  fromMin: number;
  toMin: number;
  anchor: AnchorRect;
  tz: TimeZone;
  spaces: SpaceDTO[] | undefined;
  defaultSpaceId: string;
  granularityMin?: number;
  onClose: () => void;
}

export function InlineCreatePopover({
  date,
  fromMin,
  toMin,
  anchor,
  tz,
  spaces,
  defaultSpaceId,
  granularityMin = 15,
  onClose,
}: Props) {
  const { t } = useTranslation('calendar');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'task' | 'event'>('task');
  const [spaceId, setSpaceId] = useState(defaultSpaceId);
  const createTask = useAction(calendarCreateTaskAction);
  const createEvent = useAction(calendarCreateEventAction);

  const durationMin = Math.max(granularityMin, toMin - fromMin);
  const visibleSpaces = (spaces ?? []).filter((s) => s.visible && s.archivedAt == null);
  const resolvedSpaceId = visibleSpaces.some((s) => s.id === spaceId)
    ? spaceId
    : (visibleSpaces[0]?.id ?? spaceId);

  function submit(): void {
    const trimmed = title.trim();
    if (!trimmed) return;
    const startAt = toInstantMs(date, fromMin, tz);
    const endAt = toInstantMs(date, toMin, tz);
    const id = crypto.randomUUID();
    if (kind === 'task') {
      createTask.run({
        body: {
          id,
          spaceId: resolvedSpaceId,
          title: trimmed,
          startAt,
          endAt,
          estimateMin: durationMin,
        },
      });
    } else {
      createEvent.run({
        body: { id, spaceId: resolvedSpaceId, title: trimmed, startAt, endAt, tz, busy: true },
      });
    }
    onClose();
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  const place = anchor.right + 12 <= window.innerWidth ? anchor.right + 12 : anchor.left - 292;
  const popStyle = {
    position: 'fixed',
    left: place,
    top: Math.max(8, anchor.top - 6),
    zIndex: 40,
  } as const;

  return (
    <FloatingPortal>
      <div className="cal-create" style={popStyle} role="dialog" aria-label={t('create.task')}>
        <Segmented
          value={kind}
          options={[
            { value: 'task', label: t('create.task') },
            { value: 'event', label: t('create.event') },
          ]}
          onChange={(v) => setKind(v as 'task' | 'event')}
        />
        <input
          className="input"
          placeholder={t('create.titlePlaceholder')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={onKeyDown}
          aria-label={t('create.titlePlaceholder')}
        />
        <div className="cal-create__row">
          <select
            className="select"
            value={resolvedSpaceId}
            onChange={(e) => setSpaceId(e.target.value)}
            aria-label={t('create.task')}
          >
            {visibleSpaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <span className="chip cal-create__dur">{formatDuration(durationMin)}</span>
        </div>
        <div className="cal-create__row" style={{ justifyContent: 'flex-end' }}>
          <span className="cal-create__time">
            {t('create.selection', {
              from: minutesToTime(fromMin),
              to: minutesToTime(toMin),
              duration: formatDuration(durationMin),
            })}
          </span>
          <button className="btn btn--ghost btn--sm" onClick={onClose}>
            {t('create.cancel')}
          </button>
          <button className="btn btn--primary btn--sm" onClick={submit} disabled={!title.trim()}>
            <Icon name="plus" />
            {t('create.add')}
          </button>
        </div>
      </div>
    </FloatingPortal>
  );
}

function toInstantMs(date: string, minutesOfDay: number, tz: TimeZone): number {
  const rounded = Math.round(minutesOfDay);
  const dayOffset = Math.floor(rounded / 1440);
  const m = ((rounded % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return Temporal.PlainDateTime.from(`${addDays(date, dayOffset)}T${hh}:${mm}`)
    .toZonedDateTime(tz, { disambiguation: 'compatible' }).epochMilliseconds;
}
