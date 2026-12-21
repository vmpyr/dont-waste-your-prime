// Step 2 · Your day: 24h boundary bar + per-weekday table + night display.
import { useTranslation } from 'react-i18next';
import type { BoundarySettings, DayBoundary, NightRender } from '@prime/contracts';
import { Switch, TimeInput } from '../../../ui/index.ts';
import { DayRing } from '../DayRing.tsx';

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

/** HH:MM; the end of the day may also be 00:00 (midnight at day end). */
export function isValidBoundaryTime(v: string): boolean {
  return TIME_RE.test(v);
}

export interface StepDayValue {
  boundaries: BoundarySettings;
  nightRender: NightRender;
}

interface StepDayProps {
  value: StepDayValue;
  onChange: (v: StepDayValue) => void;
}

export function defaultBoundaries(): BoundarySettings {
  const def = { start: '08:00', end: '00:00' } as const;
  return {
    perWeekday: false,
    default: def,
    days: {
      1: def, 2: def, 3: def, 4: def, 5: def, 6: def, 7: def,
    },
  };
}

export function StepDay({ value, onChange }: StepDayProps) {
  const { t } = useTranslation('onboarding');
  const { boundaries, nightRender } = value;

  const setDefault = (b: DayBoundary): void => {
    onChange({
      ...value,
      boundaries: { ...boundaries, default: b },
    });
  };
  const setPerWeekday = (on: boolean): void => {
    // First time the table is shown it seeds from the dragged default bar,
    // so Mon–Sun don't linger on the initial 08:00–00:00 preset.
    const seeded: BoundarySettings['days'] = on && !boundaries.perWeekday
      ? { 1: boundaries.default, 2: boundaries.default, 3: boundaries.default, 4: boundaries.default, 5: boundaries.default, 6: boundaries.default, 7: boundaries.default }
      : boundaries.days;
    onChange({
      ...value,
      boundaries: { ...boundaries, perWeekday: on, days: seeded },
    });
  };
  const setDay = (weekday: number, b: DayBoundary): void => {
    const days = { ...boundaries.days, [weekday]: b };
    onChange({ ...value, boundaries: { ...boundaries, perWeekday: true, days } });
  };

  const invalidDays = boundaries.perWeekday
    ? WEEKDAYS.filter((d) => {
        const b = boundaries.days[d] ?? boundaries.default;
        return !isValidBoundaryTime(b.start) || !isValidBoundaryTime(b.end);
      })
    : [];

  return (
    <>
      <div className="ob-day">
        <DayRing
          variant="ob"
          start={boundaries.default.start}
          end={boundaries.default.end}
          onChange={(start, end) => setDefault({ start, end })}
        />
        <p className="ob-helper">
          <svg className="i">
            <use href="#i-info" />
          </svg>
          {t('step.day.helper')}
        </p>
      </div>
      <div className="ob-row">
        <span className="ob-row__label">{t('step.day.perWeekday')}</span>
        <span className="ob-row__help">{t('step.day.perWeekdayHelp')}</span>
        <Switch checked={boundaries.perWeekday} onChange={setPerWeekday} label={t('step.day.perWeekday')} />
      </div>
      {boundaries.perWeekday && (
        <div className="ob-perday">
          {WEEKDAYS.map((d) => {
            const b = boundaries.days[d] ?? boundaries.default;
            const bad = !isValidBoundaryTime(b.start) || !isValidBoundaryTime(b.end);
            return (
              <div className="ob-perday__row" key={d}>
                <span className="ob-perday__day">{t(`step.day.weekday.${DAY_KEYS[d - 1]}`)}</span>
                <span className="ob-perday__grow" />
                <span className="ob-perday__inp">
                  <span className="ob-perday__lbl">{t('step.day.starts')}</span>
                  <TimeInput value={b.start} aria-invalid={bad || undefined} onChange={(start) => setDay(d, { ...b, start })} />
                </span>
                <span className="ob-perday__inp">
                  <span className="ob-perday__lbl">{t('step.day.ends')}</span>
                  <TimeInput value={b.end} aria-invalid={bad || undefined} onChange={(end) => setDay(d, { ...b, end })} />
                </span>
              </div>
            );
          })}
          {invalidDays.length > 0 && (
            <p className="ob-perday__error" role="alert">
              {t('step.day.invalidTime')}
            </p>
          )}
        </div>
      )}
      <div className="ob-group">
        <span className="ob-group__title">{t('step.day.nightGroup')}</span>
        <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
          {(['collapsed', 'expanded'] as NightRender[]).map((mode) => {
            const titleKey = mode === 'collapsed' ? 'collapseTitle' : 'expandTitle';
            const descKey = mode === 'collapsed' ? 'collapseDesc' : 'expandDesc';
            return (
              <label key={mode} className="ob-opt">
                <input
                  className="ob-opt__input"
                  type="radio"
                  name="night-render"
                  aria-label={t(`step.day.${titleKey}`)}
                  checked={nightRender === mode}
                  onChange={() => onChange({ ...value, nightRender: mode })}
                />
                <span className="ob-opt__box">
                  <span className="ob-opt__body">
                    <span
                      className={[
                        'ob-opt__prev',
                        mode === 'collapsed' && 'ob-opt__prev--strip',
                        mode === 'expanded' && 'ob-opt__prev--expanded',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <svg className="i">
                        <use href="#i-moon" />
                      </svg>
                      {t('step.day.night')}
                    </span>
                    <span className="ob-opt__title">{t(`step.day.${titleKey}`)}</span>
                    <span className="ob-opt__desc">{t(`step.day.${descKey}`)}</span>
                  </span>
                  <span className="ob-opt__radio" />
                </span>
              </label>
            );
          })}
        </div>
      </div>
    </>
  );
}