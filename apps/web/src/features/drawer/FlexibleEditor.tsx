// Flexible routine schedule editor: count/period/duration, preferred
// windows (per-weekday time ranges), min gap between sessions.
import { useTranslation } from 'react-i18next';
import type { FlexibleRule, LocalTime, Weekday } from '@prime/contracts';
import { Button, IconButton, Select, TimeInput } from '../../ui/index.ts';
import { DurationInput } from '../../ui/index.ts';
import { Icon } from '../../icons/sprite.tsx';
import { Stepper, WeekdayChips } from './bits.tsx';

export interface FlexibleEditorProps {
  value: FlexibleRule;
  onChange: (rule: FlexibleRule) => void;
  disabled?: boolean;
}

export function FlexibleEditor({ value, onChange, disabled = false }: FlexibleEditorProps) {
  const { t } = useTranslation('drawer');

  function updateWindow(index: number, patch: Partial<{ weekdays: Weekday[]; start: LocalTime; end: LocalTime }>): void {
    onChange({
      ...value,
      windows: value.windows.map((w, i) => (i === index ? { ...w, ...patch } : w)),
    });
  }

  return (
    <div>
      <div className="dr-flex-line">
        <Stepper value={value.count} onChange={(count) => onChange({ ...value, count })} label={t('routine.count')} disabled={disabled} />
        <span>{t('routine.timesPer')}</span>
        <Select
          style={{ width: 96 }}
          value={value.period}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, period: e.target.value as FlexibleRule['period'] })}
        >
          <option value="day">{t('routine.day')}</option>
          <option value="week">{t('routine.week')}</option>
          <option value="month">{t('routine.month')}</option>
        </Select>
        <span>·</span>
        <DurationInput
          className="input"
          style={{ width: 76, textAlign: 'right' }}
          value={value.durationMin}
          onChange={(durationMin) => onChange({ ...value, durationMin })}
          disabled={disabled}
        />
        <span>{t('routine.each')}</span>
      </div>

      <div className="dr-section">
        <div className="dr-section__head">
          <span className="dr-section__title">{t('routine.preferredWindows')}</span>
        </div>
        {value.windows.length === 0 && (
          <Button variant="ghost" size="sm" className="dr-addslot" onClick={() => onChange({ ...value, windows: [{ weekdays: [], start: '09:00', end: '12:00' }] })} disabled={disabled}>
            <svg className="i">
              <use href="#i-plus" />
            </svg>
            {t('routine.addWindow')}
          </Button>
        )}
        {value.windows.map((window, index) => (
          <div key={index} className={['dr-rule-row', window.weekdays.length === 0 || window.end <= window.start ? 'is-error' : ''].filter(Boolean).join(' ')}>
            <div className="dr-rule-row__head">
              <WeekdayChips
                value={window.weekdays}
                onChange={(weekdays) => updateWindow(index, { weekdays })}
                error={window.weekdays.length === 0}
                disabled={disabled}
              />
            </div>
            <div className="dr-rule-row__slots">
              <div className="dr-slot">
                <TimeInput value={window.start} onChange={(start) => updateWindow(index, { start })} disabled={disabled} />
                <span className="text-3">–</span>
                <TimeInput value={window.end} onChange={(end) => updateWindow(index, { end })} disabled={disabled} />
                <IconButton
                  icon="x"
                  size="sm"
                  label={t('routine.removeWindow')}
                  onClick={() => onChange({ ...value, windows: value.windows.filter((_, i) => i !== index) })}
                  disabled={disabled}
                />
              </div>
            </div>
            {window.weekdays.length === 0 && (
              <div className="dr-rule-row__err">
                <Icon name="alert-circle" />
                {t('errors.weekdayRequired')}
              </div>
            )}
            {window.weekdays.length > 0 && window.end <= window.start && (
              <div className="dr-slot__err">
                <Icon name="alert-circle" />
                {t('errors.endAfterStart')}
              </div>
            )}
          </div>
        ))}
        {value.windows.length > 0 && (
          <Button variant="ghost" size="sm" className="dr-addslot" style={{ marginTop: 8 }} onClick={() => onChange({ ...value, windows: [...value.windows, { weekdays: [], start: '09:00', end: '12:00' }] })} disabled={disabled}>
            <svg className="i">
              <use href="#i-plus" />
            </svg>
            {t('routine.addWindow')}
          </Button>
        )}
      </div>

      <div className="dr-flex-line" style={{ marginTop: 12 }}>
        <span>{t('routine.minGap')}</span>
        <Stepper value={value.minGapDays} onChange={(minGapDays) => onChange({ ...value, minGapDays })} min={0} label={t('routine.minGap')} disabled={disabled} />
        <span className="text-2">{value.minGapDays === 1 ? t('routine.day') : t('routine.days')}</span>
      </div>
    </div>
  );
}
