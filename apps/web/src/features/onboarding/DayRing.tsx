// Visual 24h day bar with draggable day-start/day-end handles
// (15-minute snap) and live time inputs; emits `.ob-day__*` (onboarding)
// or `.st-daybar` (settings) markup.
import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/index.ts';

export interface DayRingProps {
  /** LocalTime "HH:MM". */
  start: string;
  /** LocalTime "HH:MM" — 00:00 means midnight at the end of the day. */
  end: string;
  onChange: (start: string, end: string) => void;
  disabled?: boolean;
  /** 'ob' renders the onboarding bar, 'st' the settings bar. */
  variant?: 'ob' | 'st';
}

const SNAP = 15;
const MIDNIGHT = '00:00';

function toMin(t: string): number {
  const [h, m] = t.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

function toTime(min: number): string {
  const m = ((Math.round(min / SNAP) * SNAP) % 1440 + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Position % (0–100) of a LocalTime on the 24h bar; 00:00 = 100 (next midnight). */
function posOf(t: string): number {
  const m = toMin(t);
  return m === 0 ? 100 : (m / 1440) * 100;
}

export function DayRing({ start, end, onChange, disabled = false, variant = 'ob' }: DayRingProps) {
  const { t: tob } = useTranslation('onboarding');
  const { t: tst } = useTranslation('settings');
  const barRef = useRef<HTMLDivElement>(null);
  const ob = variant === 'ob';

  const startPos = posOf(start);
  const endRaw = toMin(end);
  const endPos = endRaw === 0 ? 100 : (endRaw / 1440) * 100;

  // Day spans [startPos, endPos]; when end <= start (excluding 00:00) it wraps
  // past midnight, rendered as two segments.
  const wraps = endRaw !== 0 && endRaw <= toMin(start);
  const daySegments = wraps
    ? [
        { left: `${startPos}%`, width: `${100 - startPos}%` },
        { left: '0%', width: `${endPos}%` },
      ]
    : [{ left: `${startPos}%`, width: `${Math.max(0, endPos - startPos)}%` }];

  const minFromEvent = (clientX: number): number => {
    const el = barRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return frac * 1440;
  };

  const moveHandle = (which: 'start' | 'end') => (e: ReactPointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    const min = minFromEvent(e.clientX);
    if (which === 'start') onChange(toTime(min), end);
    else onChange(start, min >= 1425 ? '00:00' : toTime(min));
  };

  const onPointerDown = (which: 'start' | 'end') => (e: ReactPointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    moveHandle(which)(e);
  };

  // Keyboard equivalent of the drag handles: arrows move in 15-minute steps.
  const keyMove = (which: 'start' | 'end') => (e: React.KeyboardEvent) => {
    if (disabled) return;
    const dir = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (which === 'start') {
      const next = Math.min(1425, Math.max(0, toMin(start) + dir * SNAP));
      onChange(toTime(next), end);
    } else {
      const current = endRaw === 0 ? 1440 : endRaw;
      const next = Math.min(1440, Math.max(0, current + dir * SNAP));
      onChange(start, next >= 1440 ? '00:00' : toTime(next));
    }
  };

  // Slider props shared by both variants' handles.
  const sliderProps = (which: 'start' | 'end') => {
    const valueMin = which === 'start' ? toMin(start) : endRaw === 0 ? 1440 : endRaw;
    const time = which === 'start' ? start : end;
    const label = which === 'start' ? tob('step.day.dayStarts', { time }) : tob('step.day.dayEnds', { time });
    return {
      role: 'slider' as const,
      'aria-label': label,
      'aria-valuemin': 0,
      'aria-valuemax': 1440,
      'aria-valuenow': valueMin,
      'aria-valuetext': `${label} · ${valueMin / 60}h`,
      tabIndex: disabled ? -1 : 0,
      onKeyDown: keyMove(which),
    };
  };

  if (ob) {
    return (
      <div className="ob-day__row">
        <div className="ob-day__barwrap">
          <div className="ob-day__bar" ref={barRef}>
            <span className="ob-day__night">
              <Icon name="moon" />
              {tob('step.day.night')}
            </span>
            <span className="ob-day__light" style={daySegments[0] as CSSProperties} />
            {wraps && daySegments[1] && <span className="ob-day__light" style={daySegments[1] as CSSProperties} />}
            <span
              className="ob-day__handle ob-day__handle--start"
              style={{ left: `${startPos}%` }}
              {...sliderProps('start')}
              onPointerDown={onPointerDown('start')}
              onPointerMove={(e) => e.buttons > 0 && moveHandle('start')(e)}
            >
              <span className="ob-day__handle-line" />
              <span className="ob-day__handle-dot" />
              <span className="ob-day__handle-label">{tob('step.day.dayStarts', { time: start })}</span>
            </span>
            <span
              className="ob-day__handle ob-day__handle--end"
              style={{ left: `${endPos}%` }}
              {...sliderProps('end')}
              onPointerDown={onPointerDown('end')}
              onPointerMove={(e) => e.buttons > 0 && moveHandle('end')(e)}
            >
              <span className="ob-day__handle-line" />
              <span className="ob-day__handle-dot" />
              <span className="ob-day__handle-label">{tob('step.day.dayEnds', { time: end })}</span>
            </span>
          </div>
          <div className="ob-day__ticks">
            {['00', '06', '12', '18', '24'].map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="st-daybar" ref={barRef}>
        <span className="st-daybar__night" />
        <span className="st-daybar__day" style={daySegments[0] as CSSProperties} />
        {wraps && daySegments[1] && <span className="st-daybar__day" style={daySegments[1] as CSSProperties} />}
        <span className="st-daybar__label" style={{ left: 8 }}>
          <Icon name="moon" />
          {MIDNIGHT}
        </span>
        <span className="st-daybar__label" style={{ left: `calc(${startPos}% + 22px)` }}>
          {start}
        </span>
        <span className="st-daybar__label" style={{ right: 26 }}>
          <Icon name="sun" />
          {end}
        </span>
        <span
          className="st-daybar__handle"
          style={{ left: `calc(${startPos}% - 7px)` }}
          {...sliderProps('start')}
          onPointerDown={onPointerDown('start')}
          onPointerMove={(e) => e.buttons > 0 && moveHandle('start')(e)}
        />
        <span
          className="st-daybar__handle"
          style={{ left: `calc(${endPos}% - 14px)` }}
          {...sliderProps('end')}
          onPointerDown={onPointerDown('end')}
          onPointerMove={(e) => e.buttons > 0 && moveHandle('end')(e)}
        />
      </div>
      <div className="st-daybar-inputs">
        <label className="st-daybar-input">
          <span>{tst('display.starts')}</span>
          <input className="input input--time" value={start} onChange={(e) => onChange(e.target.value, end)} />
        </label>
        <label className="st-daybar-input">
          <span>{tst('display.ends')}</span>
          <input className="input input--time" value={end} onChange={(e) => onChange(start, e.target.value)} />
        </label>
        <span className="st-daybar-hint">{tst('display.dayBarHelper')}</span>
      </div>
    </div>
  );
}
