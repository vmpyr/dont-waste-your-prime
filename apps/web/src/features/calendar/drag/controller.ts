// DragController — single instance. Pointer Events + setPointerCapture;
// the portal ghost is moved via transform in rAF, never React state per move.
// React state changes only at drag start (armed) and at drop.
// A pointer-down without movement is a click (block opens, no drop); movement
// >4px (mouse) or a 300ms long-press (touch) arms the drag.
import type { BoundarySettings, LocalDate, TimeZone } from '@prime/contracts';
import { isNight, toInstant } from '@prime/core';
import { useDrag } from '../../../state/drag.ts';
import { minutesToTime, snapMinute, yToDayMinutes } from './snapping.ts';
import type { BlockSize } from '../block/blockModel.ts';

export interface DragItemInfo {
  id: string;
  type: 'task' | 'event';
  title: string;
  color: string;
  projectColor: string | null;
  startAt: number;
  endAt: number;
  durationMin: number;
  size: BlockSize;
  routineId?: string | null;
  occurrenceKey?: string | null;
  /** Event id for event items (the occurrence key is the drag id). */
  taskId?: string;
}

export interface DropResult {
  from: number;
  to: number;
  altKey: boolean;
  night: boolean;
  date: LocalDate;
  kind: 'move' | 'resize' | 'schedule' | 'month';
}

export interface DragStartConfig {
  kind: 'move' | 'resize' | 'schedule' | 'month';
  item: DragItemInfo;
  /** Vertical offset inside the block at grab (minutes) — move keeps it. */
  grabOffsetMin?: number;
  onDrop: (drop: DropResult) => void;
  onCancel?: () => void;
  formatLabel: (from: number, to: number) => string;
}

export interface GridRef {
  bodyEl: HTMLElement | null;
  columns: Array<{ date: LocalDate; el: HTMLElement | null }>;
  axisStartH: number;
  hourPx: number;
  tz: TimeZone;
  boundaries: BoundarySettings;
  granularityMin: number;
}

const TOUCH_LONG_PRESS_MS = 300;
const TOUCH_MOVE_CANCEL_PX = 8;
const MOUSE_ARM_PX = 4;
const EDGE_SCROLL_ZONE = 40;
const EDGE_SCROLL_STEP = 10;

class DragControllerImpl {
  private grid: GridRef | null = null;
  private config: DragStartConfig | null = null;
  private ghostEl: HTMLElement | null = null;
  private labelEl: HTMLElement | null = null;
  private pointerEl: HTMLElement | null = null;
  private pointerId: number | null = null;
  private rafId = 0;
  private moveX = 0;
  private moveY = 0;
  private altKey = false;
  private armed = false;
  private suppressClick = false;
  private longPressTimer = 0;
  private startX = 0;
  private startY = 0;
  private onKeyEsc: ((e: KeyboardEvent) => void) | null = null;

  registerGrid(grid: GridRef): void {
    this.grid = grid;
  }

  unregisterGrid(): void {
    if (this.grid) this.grid = null;
  }

  /** The active item (for the ghost renderer). */
  get activeItem(): DragItemInfo | null {
    return this.config?.item ?? null;
  }

  get isActive(): boolean {
    return this.config != null;
  }

  attachGhost(ghost: HTMLElement | null, label: HTMLElement | null): void {
    this.ghostEl = ghost;
    this.labelEl = label;
  }

  /** True when the last pointer interaction was a real drag (block the click). */
  shouldSuppressClick(): boolean {
    const s = this.suppressClick;
    this.suppressClick = false;
    return s;
  }

  /**
   * Begin a drag from a pointer event on `el`. For touch this waits for a
   * 300 ms long-press (with haptic) unless the pointer moves >8px first.
   */
  begin(
    e: {
      clientX: number;
      clientY: number;
      pointerId: number;
      pointerType: string;
      altKey?: boolean;
    },
    el: HTMLElement,
    config: DragStartConfig,
  ): void {
    this.config = config;
    this.altKey = e.altKey ?? false;
    this.pointerEl = el;
    this.pointerId = e.pointerId;
    this.moveX = e.clientX;
    this.moveY = e.clientY;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.armed = false;
    this.suppressClick = false;
    el.setPointerCapture(e.pointerId);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onCancel);
    this.onKeyEsc = (ev) => {
      if (ev.key === 'Escape') this.cancel();
    };
    window.addEventListener('keydown', this.onKeyEsc);
    if (e.pointerType === 'touch') {
      this.longPressTimer = window.setTimeout(() => {
        this.arm();
        navigator.vibrate?.(10);
      }, TOUCH_LONG_PRESS_MS);
    }
  }

  private arm(): void {
    if (this.armed || !this.config) return;
    this.armed = true;
    const item = this.config.item;
    const kind =
      this.config.kind === 'resize'
        ? 'resize'
        : this.config.kind === 'schedule'
          ? 'sidebar'
          : this.config.kind === 'month'
            ? 'month'
            : 'block';
    useDrag.getState().start({
      kind,
      itemId: item.id,
      itemType: item.type,
      anchor: item.startAt,
      dragging: true,
      taskId: item.type === 'task' ? item.id : item.taskId,
      occurrenceKey: item.occurrenceKey,
      from: item.startAt,
      to: item.endAt,
      durationMin: item.durationMin,
    });
    this.scheduleTick();
  }

  move(e: { clientX: number; clientY: number; altKey?: boolean; pointerType: string }): void {
    if (!this.config) return;
    const dist = Math.hypot(e.clientX - this.startX, e.clientY - this.startY);
    if (!this.armed) {
      if (e.pointerType === 'touch') {
        if (dist > TOUCH_MOVE_CANCEL_PX) {
          window.clearTimeout(this.longPressTimer);
          this.cancel();
        }
      } else if (dist > MOUSE_ARM_PX) {
        this.arm();
      } else {
        return;
      }
    }
    this.moveX = e.clientX;
    this.moveY = e.clientY;
    this.altKey = e.altKey ?? false;
    this.scheduleTick();
  }

  cancel(): void {
    if (!this.config) return;
    const onCancel = this.config.onCancel;
    this.cleanup();
    onCancel?.();
  }

  private onMove = (e: PointerEvent): void => {
    e.preventDefault();
    this.move({
      clientX: e.clientX,
      clientY: e.clientY,
      altKey: e.altKey,
      pointerType: e.pointerType,
    });
  };

  private onUp = (e: PointerEvent): void => {
    e.preventDefault();
    if (!this.config) return;
    if (!this.armed) {
      // Plain click — no drag, no drop; the element's onClick proceeds.
      this.cleanup();
      return;
    }
    this.suppressClick = true;
    const config = this.config;
    const drop = this.computeDrop();
    this.cleanup();
    if (drop) config.onDrop(drop);
  };

  private onCancel = (): void => {
    this.cancel();
  };

  private cleanup(): void {
    window.clearTimeout(this.longPressTimer);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    if (this.onKeyEsc) window.removeEventListener('keydown', this.onKeyEsc);
    this.onKeyEsc = null;
    const el = this.pointerEl;
    if (el && this.pointerId != null) {
      el.removeEventListener('pointermove', this.onMove);
      el.removeEventListener('pointerup', this.onUp);
      el.removeEventListener('pointercancel', this.onCancel);
      try {
        el.releasePointerCapture(this.pointerId);
      } catch {
        /* capture may already be gone */
      }
    }
    this.pointerEl = null;
    this.pointerId = null;
    this.config = null;
    this.ghostEl = null;
    this.labelEl = null;
    this.armed = false;
    useDrag.getState().end();
  }

  private scheduleTick(): void {
    if (!this.rafId) this.rafId = requestAnimationFrame(() => this.tick());
  }

  private tick(): void {
    this.rafId = 0;
    if (!this.config) return;
    const drop = this.computeDrop();
    if (drop) {
      if (this.ghostEl) {
        const width = 200;
        const hourPx = this.grid?.hourPx ?? 48;
        const height = Math.max(18, ((drop.to - drop.from) / 3600000) * hourPx);
        this.ghostEl.style.transform = `translate(${this.moveX - width / 2}px, ${this.moveY - 8}px)`;
        this.ghostEl.style.width = `${width}px`;
        this.ghostEl.style.height = `${height}px`;
        if (this.labelEl) this.labelEl.textContent = this.config.formatLabel(drop.from, drop.to);
      }
    }
    this.autoScroll();
  }

  private computeDrop(): DropResult | null {
    const grid = this.grid;
    const config = this.config;
    if (!grid || !config) return null;
    const step = this.altKey ? 5 : grid.granularityMin;
    const item = config.item;
    let best: { date: LocalDate; el: HTMLElement } | null = null;
    for (const col of grid.columns) {
      if (!col.el) continue;
      const rect = col.el.getBoundingClientRect();
      // Month cells form a 2-D grid: only match the cell under the pointer.
      if (config.kind === 'month') {
        if (
          this.moveX >= rect.left &&
          this.moveX < rect.right &&
          this.moveY >= rect.top &&
          this.moveY < rect.bottom
        ) {
          best = { date: col.date, el: col.el };
          break;
        }
      } else if (this.moveX >= rect.left && this.moveX < rect.right) {
        best = { date: col.date, el: col.el };
        break;
      }
    }
    if (!best) return null;
    const rect = best.el.getBoundingClientRect();
    const rawMin = yToDayMinutes(this.moveY, rect, grid.axisStartH * 60, grid.hourPx);

    if (config.kind === 'resize') {
      const startMin = wallMinutesOf(item.startAt, grid.tz);
      const endMin = snapMinute(rawMin, step);
      const duration = Math.max(step, endMin - startMin);
      const from = toInstant(best.date, minutesToTime(startMin), grid.tz);
      const to = toInstant(best.date, minutesToTime(startMin + duration), grid.tz);
      return {
        from,
        to,
        altKey: this.altKey,
        night: isNight(from, grid.boundaries, grid.tz),
        date: best.date,
        kind: 'resize',
      };
    }

    if (config.kind === 'month') {
      // Keep the original time-of-day, change the date.
      const orig = Temporal.Instant.fromEpochMilliseconds(item.startAt).toZonedDateTimeISO(grid.tz);
      const time = `${String(orig.hour).padStart(2, '0')}:${String(orig.minute).padStart(2, '0')}`;
      const from = toInstant(best.date, time, grid.tz);
      const to = toInstant(best.date, minutesToTime(wallMinutesOf(item.endAt, grid.tz)), grid.tz);
      return {
        from,
        to,
        altKey: this.altKey,
        night: isNight(from, grid.boundaries, grid.tz),
        date: best.date,
        kind: config.kind,
      };
    }

    // move / schedule: snap the start, keep the duration.
    const grabOffset = config.grabOffsetMin ?? 0;
    const startMin = snapMinute(rawMin - grabOffset, step);
    const from = toInstant(best.date, minutesToTime(startMin), grid.tz);
    const to = from + item.durationMin * 60000;
    return {
      from,
      to,
      altKey: this.altKey,
      night: isNight(from, grid.boundaries, grid.tz),
      date: best.date,
      kind: config.kind === 'schedule' ? 'schedule' : 'move',
    };
  }

  private autoScroll(): void {
    const grid = this.grid;
    if (!grid?.bodyEl) return;
    const rect = grid.bodyEl.getBoundingClientRect();
    let dx = 0;
    let dy = 0;
    if (this.moveY < rect.top + EDGE_SCROLL_ZONE) dy = -EDGE_SCROLL_STEP;
    else if (this.moveY > rect.bottom - EDGE_SCROLL_ZONE) dy = EDGE_SCROLL_STEP;
    if (this.moveX < rect.left + EDGE_SCROLL_ZONE) dx = -EDGE_SCROLL_STEP;
    else if (this.moveX > rect.right - EDGE_SCROLL_ZONE) dx = EDGE_SCROLL_STEP;
    if (dx !== 0 || dy !== 0) {
      grid.bodyEl.scrollTop += dy;
      grid.bodyEl.scrollLeft += dx;
      this.scheduleTick();
    }
  }
}

function wallMinutesOf(t: number, tz: TimeZone): number {
  const z = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz);
  return z.hour * 60 + z.minute;
}

export const dragController = new DragControllerImpl();
