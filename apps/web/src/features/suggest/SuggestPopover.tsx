// Suggest popover: three ranked slots for a task with quality pills and
// reason chips. Hover shows a ghost preview, click places (optimistic), the
// ✕ rejects the slot ("Never here"), footer offers drag-place / plan review.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FloatingPortal,
  arrow,
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import { rejectSuggestion, type LocalDate, type SuggestedSlot } from '@prime/contracts';
import { formatDayLabel, formatDuration, formatRange, formatTime } from '@prime/core';
import { api } from '../../api/client.ts';
import { useSettings } from '../../hooks/useQueries.ts';
import { useOnline } from '../../hooks/useOnline.ts';
import { useSelection } from '../../state/selection.ts';
import { useToasts } from '../../state/toasts.ts';
import { useUndo, undoLast } from '../../state/undo.ts';
import { queryClient } from '../../app/queryClient.ts';
import { Button, Icon } from '../../ui/index.ts';
import { runAction } from '../completion/runAction.ts';
import { patchTaskPlaced, patchTaskUnplaced } from './fixture.ts';
import { ReasonChips } from './ReasonChips.tsx';
import { openPlan } from './commands.ts';
import { useSuggestSlots, useSuggestTask } from './useQueries.ts';
import { useSuggestUi, type SuggestRequest } from './store.ts';

const FIXTURES = import.meta.env.VITE_FIXTURES === '1';

export function SuggestPopover({ request, onClose }: { request: SuggestRequest; onClose: () => void }) {
  const { t } = useTranslation('suggest');
  const { data: settings } = useSettings();
  const tz = settings?.timezone ?? 'UTC';
  const hour12 = settings?.hour12 ?? settings?.resolvedLocale.hour12 ?? false;
  const online = useOnline();
  const [allowAfterDeadline, setAllowAfterDeadline] = useState(false);
  const [hiddenStarts, setHiddenStarts] = useState<Set<number>>(new Set());

  const arrowRef = useRef<HTMLSpanElement>(null);
  const { refs, floatingStyles, context, middlewareData } = useFloating({
    open: true,
    onOpenChange: (open) => !open && onClose(),
    placement: 'right',
    middleware: [offset(8), flip(), shift({ padding: 8 }), arrow({ element: arrowRef })], // eslint-disable-line react-hooks/refs
    whileElementsMounted: autoUpdate,
  });

  useEffect(() => {
    if (request.anchorEl) refs.setReference(request.anchorEl);
  }, [request.anchorEl, refs]);

  const dismiss = useDismiss(context, { outsidePress: true, escapeKey: true });
  const { getFloatingProps } = useInteractions([dismiss]);

  const taskQuery = useSuggestTask(request.taskId);
  const slotsQuery = useSuggestSlots(request.taskId, allowAfterDeadline);
  const task = taskQuery.data?.task;
  const allSlots = slotsQuery.data?.slots ?? [];
  const slots = allSlots.filter((s) => !hiddenStarts.has(s.startAt));
  const reasonIfEmpty = slotsQuery.data?.reasonIfEmpty ?? null;
  const showDeadlineEmpty = reasonIfEmpty === 'no_slot_before_deadline' && !allowAfterDeadline;

  function place(slot: SuggestedSlot): void {
    if (FIXTURES) {
      patchTaskPlaced(queryClient, request.taskId, slot.startAt, slot.endAt);
    } else {
      runAction('scheduleTask', { params: { id: request.taskId }, body: { startAt: slot.startAt, endAt: slot.endAt } });
    }
    useUndo.getState().push({ label: t('popover.undo'), inverse: () => undoPlace() });
    useToasts.getState().show({
      variant: 'success',
      message: t('popover.placed', {
        day: t(`weekday.${Temporal.Instant.fromEpochMilliseconds(slot.startAt).toZonedDateTimeISO(tz).dayOfWeek}`, {
          ns: 'calendar',
        }),
        time: formatTime(slot.startAt, tz, hour12),
      }),
      duration: 8000,
      actions: [{ label: t('popover.undo'), onClick: () => void undoLast() }],
    });
    onClose();
  }

  function undoPlace(): void {
    if (FIXTURES) patchTaskUnplaced(queryClient, request.taskId);
    else runAction('unscheduleTask', { params: { id: request.taskId } });
  }

  function neverHere(slot: SuggestedSlot): void {
    if (!FIXTURES) {
      void api(rejectSuggestion, { body: { taskId: request.taskId, startAt: slot.startAt, endAt: slot.endAt } });
    }
    setHiddenStarts((prev) => new Set(prev).add(slot.startAt));
  }

  function pickOnCalendar(): void {
    useSelection.getState().select({ kind: 'task', id: request.taskId });
    onClose();
  }

  function planWeek(): void {
    onClose();
    openPlan('week');
  }

  const header = (
    <div className="sg-suggest__head">
      <span className="sg-suggest__title">
        {task ? (
          <>
            {t('popover.title', { title: task.title })}
            <span className="sg-suggest__dur">{t('popover.duration', { duration: formatDuration(task.estimateMin) })}</span>
          </>
        ) : (
          <span className="skeleton" style={{ height: 14, width: '72%', display: 'inline-block' }} />
        )}
      </span>
      <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label={t('popover.close')} onClick={onClose}>
        <Icon name="x" />
      </button>
    </div>
  );

  const body = (() => {
    if (!online) {
      return <div className="sg-noslots">{t('popover.offline')}</div>;
    }
    if (taskQuery.isLoading || slotsQuery.isLoading) {
      return (
        <div className="sg-suggest__body">
          {[0, 1, 2].map((i) => (
            <div key={i} className="sg-slot">
              <div className="skeleton" style={{ height: 14, width: '58%' }} />
              <div className="skeleton" style={{ height: 12, width: '86%' }} />
            </div>
          ))}
        </div>
      );
    }
    if (slotsQuery.isError) {
      return (
        <div className="sg-noslots">
          <span className="sg-noslots__title">{t('popover.error')}</span>
          <Button variant="secondary" size="sm" onClick={() => void slotsQuery.refetch()}>
            {t('popover.retry')}
          </Button>
        </div>
      );
    }
    if (slots.length === 0) {
      const duration = task ? formatDuration(task.estimateMin) : '';
      const deadlineDay = task?.deadlineAt
        ? t(`weekday.${Temporal.Instant.fromEpochMilliseconds(task.deadlineAt).toZonedDateTimeISO(tz).dayOfWeek}`, {
            ns: 'calendar',
          })
        : '';
      return (
        <div className="sg-noslots">
          <span className="empty__icon">
            <Icon name="calendar" />
          </span>
          <span className="sg-noslots__title">
            {showDeadlineEmpty
              ? t('popover.emptyTitle', { duration, day: deadlineDay })
              : t('popover.emptyGenericTitle', { duration })}
          </span>
          <span className="sg-noslots__hint">{showDeadlineEmpty ? t('popover.emptyHint') : t('popover.emptyGenericHint')}</span>
        </div>
      );
    }
    return (
      <div className="sg-suggest__body">
        {slots.map((slot, index) => (
          <SlotCard
            key={slot.startAt}
            slot={slot}
            rank={index + 1}
            tz={tz}
            hour12={hour12}
            onHover={(ghost) => useSuggestUi.getState().setHoverGhost(ghost)}
            onPlace={() => place(slot)}
            onNeverHere={() => neverHere(slot)}
          />
        ))}
      </div>
    );
  })();

  const surface = (
    <div className="sg-suggest">
      {header}
      {body}
      <div className="sg-slot__footer">
        <Button variant="secondary" disabled={slotsQuery.isLoading || !online} onClick={pickOnCalendar}>
          {showDeadlineEmpty ? t('popover.placeManually') : t('popover.pickOnCalendar')}
        </Button>
        {showDeadlineEmpty && (
          <Button variant="ghost" onClick={() => setAllowAfterDeadline(true)}>
            {t('popover.showAfterDeadline')}
          </Button>
        )}
        {!showDeadlineEmpty && (
          <Button variant="ghost" disabled={slotsQuery.isLoading || !online} onClick={planWeek}>
            {t('popover.planWeek')} <Icon name="chevron-right" />
          </Button>
        )}
      </div>
    </div>
  );

  if (!request.anchorEl) {
    return (
      <FloatingPortal>
        <div
          ref={refs.setFloating}
          role="dialog"
          aria-label={t('popover.title', { title: task?.title ?? '' })}
          className="sg-center popover"
          {...getFloatingProps()}
        >
          {surface}
        </div>
      </FloatingPortal>
    );
  }

  return (
    <FloatingPortal>
      <div
        role="dialog"
        aria-label={t('popover.title', { title: task?.title ?? '' })}
        // eslint-disable-next-line react-hooks/refs
        ref={refs.setFloating}
        style={floatingStyles}
        className="popover popover--right"
        {...getFloatingProps()}
      >
        <span
          ref={arrowRef}
          className="popover__arrow"
          style={{ left: middlewareData.arrow?.x, top: middlewareData.arrow?.y }}
        />
        {surface}
      </div>
    </FloatingPortal>
  );
}

interface SlotCardProps {
  slot: SuggestedSlot;
  /** Display rank (renumbered after "Never here" removes a slot). */
  rank: number;
  tz: string;
  hour12: boolean;
  onHover: (ghost: { from: number; to: number } | null) => void;
  onPlace: () => void;
  onNeverHere: () => void;
}

function SlotCard({ slot, rank, tz, hour12, onHover, onPlace, onNeverHere }: SlotCardProps) {
  const { t } = useTranslation('suggest');
  const date = Temporal.Instant.fromEpochMilliseconds(slot.startAt).toZonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
  return (
    <div
      className="sg-slot"
      onMouseEnter={() => onHover({ from: slot.startAt, to: slot.endAt })}
      onMouseLeave={() => onHover(null)}
      onClick={onPlace}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPlace();
        }
      }}
    >
      <div className="sg-slot__top">
        <span className="sg-slot__rank">{rank}</span>
        <span className="sg-slot__time">
          {formatDayLabel(date)} · {formatRange(slot.startAt, slot.endAt, tz, hour12)}
        </span>
        <span className={`sg-slot__pill sg-slot__pill--${slot.quality}`}>{t(`quality.${slot.quality}`)}</span>
        <button
          type="button"
          className="sg-slot__never"
          aria-label={t('popover.neverHere')}
          title={t('popover.neverHere')}
          onClick={(e) => {
            e.stopPropagation();
            onNeverHere();
          }}
        >
          <Icon name="x" />
        </button>
      </div>
      <div className="sg-slot__chips">
        <ReasonChips chips={slot.reasons} />
      </div>
    </div>
  );
}
