// BlockSwipe: mobile swipe gestures on a calendar block. Right-swipe past the
// threshold opens the completion sheet (tasks only); left-swipe reveals
// Skip / Reschedule, and a second left-swipe skips directly (two-step confirm).
// Wrap a CalendarBlock inside; the wrapper carries the block geometry so the
// reveal actions sit exactly behind it (see mobile.css `.mw-swipe`).
import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useDrag } from '../../../state/drag.ts';
import { openCompletion, openSkip } from '../../completion/index.ts';
import { openSuggest } from '../../suggest/index.ts';
import { Icon } from '../../../ui/index.ts';

export interface BlockSwipeProps {
  type: 'task' | 'event';
  id: string;
  /** Block geometry (`--start`/`--dur`/`--lane`/`--lanes`), same as the block. */
  style?: CSSProperties;
  children: ReactNode;
}

const ACTION_WIDTH = 128; // 2 × 64px revealed actions
const DONE_WIDTH = 72;
const OPEN_THRESHOLD = 40;

export function BlockSwipe({ type, id, style, children }: BlockSwipeProps) {
  const { t } = useTranslation('mobile');
  const [dx, setDx] = useState(0);
  const [open, setOpen] = useState<'left' | null>(null);
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<{ pointerId: number; startX: number; startY: number } | null>(null);
  const openRef = useRef<'left' | null>(null);

  function clampDx(value: number): number {
    if (value < 0) return Math.max(-ACTION_WIDTH, value);
    return Math.min(DONE_WIDTH, value);
  }

  function applyOpen(next: 'left' | null, nextDx: number): void {
    openRef.current = next;
    setOpen(next);
    setDx(nextDx);
  }

  function cleanup(): void {
    gesture.current = null;
    setDragging(false);
    window.removeEventListener('pointermove', onMoveWindow);
    window.removeEventListener('pointerup', onUpWindow);
    window.removeEventListener('pointercancel', onCancelWindow);
  }

  function onMoveWindow(e: PointerEvent): void {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointerId) return;
    // A calendar drag session owns the pointer — never fight it.
    if (useDrag.getState().session?.dragging) {
      cleanup();
      setDx(0);
      applyOpen(null, 0);
      return;
    }
    const dy = e.clientY - g.startY;
    const value = e.clientX - g.startX;
    if (Math.abs(value) < Math.abs(dy) * 1.5) return; // vertical → scroll wins
    const target = (openRef.current === 'left' ? -ACTION_WIDTH : 0) + value;
    setDx(clampDx(target));
  }

  function onUpWindow(e: PointerEvent): void {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointerId) return;
    const value = e.clientX - g.startX;
    const wasOpen = openRef.current === 'left';
    const final = (wasOpen ? -ACTION_WIDTH : 0) + value;
    cleanup();

    if (final > OPEN_THRESHOLD) {
      // Right-swipe: close an open reveal, otherwise open the completion sheet.
      if (wasOpen) {
        applyOpen(null, 0);
        return;
      }
      openCompletion(id);
      applyOpen(null, 0);
      return;
    }
    if (final < -OPEN_THRESHOLD) {
      if (wasOpen) {
        // Second swipe in the same direction triggers the primary action.
        openSkip(id);
        applyOpen(null, 0);
      } else {
        applyOpen('left', -ACTION_WIDTH);
      }
      return;
    }
    // Below threshold: snap back to the nearest stable position.
    if (wasOpen) setDx(-ACTION_WIDTH);
    else setDx(0);
  }

  function onCancelWindow(e: PointerEvent): void {
    if (!gesture.current || e.pointerId !== gesture.current.pointerId) return;
    cleanup();
    if (openRef.current === 'left') setDx(-ACTION_WIDTH);
    else setDx(0);
  }

  function onPointerDown(e: ReactPointerEvent): void {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    gesture.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY };
    setDragging(true);
    window.addEventListener('pointermove', onMoveWindow);
    window.addEventListener('pointerup', onUpWindow);
    window.addEventListener('pointercancel', onCancelWindow);
  }

  function onActionPointerDown(e: ReactPointerEvent, run: () => void): void {
    // Let the tap reach the action button without opening the block.
    e.stopPropagation();
    run();
    applyOpen(null, 0);
  }

  // Only tasks get swipe actions (events never swipe-to-complete).
  if (type !== 'task') return <>{children}</>;

  const bodyStyle: CSSProperties = {
    transform: `translateX(${open === 'left' && dx === 0 ? -ACTION_WIDTH : dx}px)`,
    transition: dragging ? 'none' : 'transform .22s var(--ease)',
  };

  return (
    <div className="mw-swipe" style={style} onPointerDown={onPointerDown}>
      <div className="mw-swipe__actions mw-swipe__actions--left">
        <button
          type="button"
          className="mw-swipe__action mw-swipe__action--done"
          aria-label={t('swipe.done')}
          onPointerDown={(e) => onActionPointerDown(e, () => openCompletion(id))}
        >
          <Icon name="check-circle" />
          {t('swipe.done')}
        </button>
      </div>
      <div className="mw-swipe__actions">
        <button
          type="button"
          className="mw-swipe__action mw-swipe__action--skip"
          aria-label={t('swipe.skip')}
          onPointerDown={(e) => onActionPointerDown(e, () => openSkip(id))}
        >
          <Icon name="skip-forward" />
          {t('swipe.skip')}
        </button>
        <button
          type="button"
          className="mw-swipe__action mw-swipe__action--resched"
          aria-label={t('swipe.reschedule')}
          onPointerDown={(e) => onActionPointerDown(e, () => openSuggest(id))}
        >
          <Icon name="calendar" />
          {t('swipe.reschedule')}
        </button>
      </div>
      <div className="mw-swipe__body" style={bodyStyle}>
        {children}
      </div>
    </div>
  );
}
