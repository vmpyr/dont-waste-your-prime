// Small drawer-building blocks: weekday chips, number stepper, star rating,
// space/project select, estimate select. Class names mirror the shared HTML
// class names.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Id, SpaceDTO, Weekday } from '@prime/contracts';
import { Icon } from '../../icons/sprite.tsx';
import { DurationInput, Select } from '../../ui/index.ts';

const WEEKDAY_LETTERS: Record<Weekday, string> = {
  1: 'M',
  2: 'T',
  3: 'W',
  4: 'T',
  5: 'F',
  6: 'S',
  7: 'S',
};

export const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** Toggleable weekday chips (`.dr-wdchip[.is-on][.is-err]`). */
export function WeekdayChips({
  value,
  onChange,
  error = false,
  disabled = false,
}: {
  value: Weekday[];
  onChange: (next: Weekday[]) => void;
  error?: boolean;
  disabled?: boolean;
}) {
  const toggle = (wd: Weekday) => {
    onChange(value.includes(wd) ? value.filter((w) => w !== wd) : [...value, wd].sort());
  };
  return (
    <span className="dr-wdchips">
      {WEEKDAYS.map((wd) => (
        <button
          key={wd}
          type="button"
          aria-pressed={value.includes(wd)}
          className={['dr-wdchip', value.includes(wd) && 'is-on', error && 'is-err'].filter(Boolean).join(' ')}
          onClick={() => toggle(wd)}
          disabled={disabled}
        >
          {WEEKDAY_LETTERS[wd]}
        </button>
      ))}
    </span>
  );
}

/** Number stepper (`.dr-num`): [-] value [+]. */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 999,
  label,
  disabled = false,
}: {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  label: string;
  disabled?: boolean;
}) {
  return (
    <span className={['dr-num', disabled && 'is-disabled'].filter(Boolean).join(' ')}>
      <button type="button" aria-label={`${label} -`} disabled={disabled} onClick={() => onChange(Math.max(min, value - 1))}>
        <Icon name="minus" />
      </button>
      <input value={value} aria-label={label} inputMode="numeric" disabled={disabled} onChange={(e) => onChange(clamp(Number(e.target.value), min, max))} />
      <button type="button" aria-label={`${label} +`} disabled={disabled} onClick={() => onChange(Math.min(max, value + 1))}>
        <Icon name="plus" />
      </button>
    </span>
  );
}

function clamp(n: number, min: number, max: number): number {
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/** Rating 1–5 stars (`.dr-stars`). */
export function StarRating({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  return (
    <span className="dr-stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name="star" className={['i', n <= value && 'is-on'].filter(Boolean).join(' ')} />
      ))}
      <input
        type="range"
        min={1}
        max={5}
        value={value || 0}
        aria-label="Rating"
        style={{ maxWidth: 120 }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </span>
  );
}

export interface SpaceOption {
  spaceId: Id;
  projectId?: Id | null;
  label: string;
}

/** Flatten spaces (+projects) into selectable options. */
export function spaceOptions(spaces: SpaceDTO[]): SpaceOption[] {
  const out: SpaceOption[] = [];
  for (const space of spaces) {
    if (space.archivedAt != null) continue;
    if (space.projects.length > 0) {
      for (const project of space.projects) {
        if (project.archivedAt != null) continue;
        out.push({ spaceId: space.id, projectId: project.id, label: `${space.name} / ${project.name}` });
      }
    }
    out.push({ spaceId: space.id, projectId: null, label: space.name });
  }
  return out;
}

/** A <select> of spaces/projects; value = spaceId, project carried on change. */
export function SpaceSelect({
  spaces,
  spaceId,
  projectId,
  onChange,
  className = '',
}: {
  spaces: SpaceDTO[];
  spaceId: Id;
  projectId?: Id | null;
  onChange: (spaceId: Id, projectId: Id | null) => void;
  /** Legacy prop kept for call-site compatibility; matching is always exact now. */
  includeProject?: boolean;
  className?: string;
}) {
  const options = spaceOptions(spaces);
  // Match the exact (space, project) pair first so a space with projects never
  // wrongly selects its first project when only the space id is known.
  const current =
    options.find((o) => o.spaceId === spaceId && (o.projectId ?? null) === (projectId ?? null)) ??
    options.find((o) => o.spaceId === spaceId);
  const value = current ? `${current.spaceId}|${current.projectId ?? ''}` : '';
  return (
    <Select
      className={className || 'select'}
      value={value}
      aria-label="Space"
      onChange={(e) => {
        const [sid, pid] = e.target.value.split('|');
        if (sid) onChange(sid, pid || null);
      }}
    >
      {options.map((opt) => (
        <option key={`${opt.spaceId}|${opt.projectId ?? ''}`} value={`${opt.spaceId}|${opt.projectId ?? ''}`}>
          {opt.label}
        </option>
      ))}
    </Select>
  );
}

/** Estimate presets (minutes) offered by EstimateSelect. */
export const ESTIMATE_PRESETS = [15, 30, 45, 60, 90, 120, 180];

/** Estimate dropdown with presets + inline custom duration (`.dr-inline`). */
export function EstimateSelect({
  value,
  onChange,
  ariaLabel,
}: {
  value: number;
  onChange: (minutes: number) => void;
  ariaLabel?: string;
}) {
  const { t } = useTranslation('drawer');
  const [customMode, setCustomMode] = useState(() => !ESTIMATE_PRESETS.includes(value));
  const typingCustom = useRef(false);

  // Reflect external value changes: non-presets show the custom input, and
  // presets switch back to the dropdown once the user isn't typing.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- sync to external value */
    if (!ESTIMATE_PRESETS.includes(value)) setCustomMode(true);
    else if (!typingCustom.current) setCustomMode(false);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [value]);

  const isCustom = customMode || !ESTIMATE_PRESETS.includes(value);

  return (
    <div className="dr-inline">
      <Select
        aria-label={ariaLabel ?? t('details.estimate')}
        value={isCustom ? 'custom' : String(value)}
        onChange={(e) => {
          const val = e.target.value;
          if (val === 'custom') {
            setCustomMode(true);
          } else {
            setCustomMode(false);
            onChange(Number(val));
          }
        }}
      >
        {ESTIMATE_PRESETS.map((min) => (
          <option key={min} value={min}>
            {t('details.estimateMin', { min })}
          </option>
        ))}
        <option value="custom">{t('details.estimateCustom')}</option>
      </Select>
      {isCustom && (
        // Wrapper tracks focus (React onBlur bubbles) without overriding the
        // DurationInput's own commit-on-blur handler.
        <span
          onFocus={() => {
            typingCustom.current = true;
          }}
          onBlur={() => {
            typingCustom.current = false;
          }}
        >
          <DurationInput
            className="input"
            style={{ width: 80, textAlign: 'right' }}
            aria-label={t('details.estimateCustomLabel')}
            value={value}
            onChange={onChange}
          />
        </span>
      )}
    </div>
  );
}

/** Section label + optional trailing control (routine drawer). */
export function SectionHead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="dr-section__head">
      <span className="dr-section__title">{title}</span>
      {children}
    </div>
  );
}
