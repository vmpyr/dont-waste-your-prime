// Event recurrence editor: preset menu + compact rule builder.
// The value is `RecurrenceRule | null` (null = doesn't repeat).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { compilePreset } from '@prime/core/recurrence';
import type { LocalDate, RecurrenceRule, RecurrenceRow } from '@prime/contracts';
import { Button, Popover, Select } from '../../ui/index.ts';
import { WeekdayChips } from './bits.tsx';
import { EndsEditor } from './EndsEditor.tsx';
import { RuleRowsEditor } from './RuleRowsEditor.tsx';
import { rowsSummary, setRuleEnds, setRuleFreq, setRuleInterval, setRuleStartsOn, setRuleWeekdays } from './recurrence.ts';

export interface RecurrenceBuilderProps {
  value: RecurrenceRule | null;
  onChange: (rule: RecurrenceRule | null) => void;
  /** Default startsOn for newly-created rules (event date). */
  startsOn: LocalDate;
  disabled?: boolean;
}

const PRESETS = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'] as const;
type PresetKey = (typeof PRESETS)[number];

function presetRule(preset: PresetKey, startsOn: LocalDate): RecurrenceRule {
  const date = Temporal.PlainDate.from(startsOn);
  return compilePreset({
    preset: preset === 'monthly' ? 'monthly_day' : preset,
    startsOn,
    ends: { type: 'never' },
    slots: [],
    weekdays: [date.dayOfWeek as 1 | 2 | 3 | 4 | 5 | 6 | 7],
    day: date.day,
    month: date.month,
    yearDay: date.day,
    weeklyInterval: 1,
  });
}

function presetLabel(preset: PresetKey, startsOn: LocalDate, t: (k: string, o?: object) => string): string {
  if (preset === 'weekly') {
    const wd = Temporal.PlainDate.from(startsOn).dayOfWeek;
    const days = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return `${t('details.weekly')} on ${days[wd] ?? ''}`;
  }
  return t(`details.${preset}`);
}

/** Short Repeat-row label for a non-row rule (monthly/yearly presets). */
export function compactRuleLabel(rule: RecurrenceRule, t: (k: string, o?: object) => string): string {
  switch (rule.freq) {
    case 'daily':
      return t('details.daily');
    case 'weekly':
      return t('details.weekly');
    case 'monthly': {
      const m = rule.monthly;
      if (!m) return t('details.monthly');
      if (m.mode === 'day') return `${t('details.monthlyOnDay')} ${m.day}`;
      return t('routine.monthlyNth');
    }
    case 'yearly': {
      const y = rule.yearly;
      return y ? `${t('details.yearlyOn')} ${MONTHS[y.month - 1]} ${y.day}` : t('details.yearly');
    }
    default:
      return t('details.doesNotRepeat');
  }
}

export function RecurrenceBuilder({ value, onChange, startsOn, disabled = false }: RecurrenceBuilderProps) {
  const { t } = useTranslation('drawer');
  const [menuOpen, setMenuOpen] = useState(false);

  if (!value) {
    return (
      <Popover
        open={menuOpen}
        onOpenChange={setMenuOpen}
        placement="bottom-end"
        trigger={
          <Button variant="secondary" size="sm" disabled={disabled}>
            {t('details.doesNotRepeat')}
            <svg className="i">
              <use href="#i-chevron-down" />
            </svg>
          </Button>
        }
        content={
          <div className="menu" role="menu">
            {PRESETS.map((p) => (
              <button
                key={p}
                className="menu__item"
                role="menuitem"
                onClick={() => {
                  onChange(presetRule(p, startsOn));
                  setMenuOpen(false);
                }}
              >
                {presetLabel(p, startsOn, (k, o) => String(t(k, o as Record<string, unknown>)))}
              </button>
            ))}
            <div className="menu__sep" />
            <button
              className="menu__item"
              role="menuitem"
              onClick={() => {
                onChange(emptyAdvancedRule(startsOn));
                setMenuOpen(false);
              }}
            >
              {t('details.custom')}
            </button>
          </div>
        }
      />
    );
  }

  return <CompactBuilder value={value} onChange={onChange} disabled={disabled} />;
}

function emptyAdvancedRule(startsOn: LocalDate): RecurrenceRule {
  const wd = Temporal.PlainDate.from(startsOn).dayOfWeek as 1 | 2 | 3 | 4 | 5 | 6 | 7;
  return {
    preset: 'advanced',
    freq: 'weekly',
    interval: 1,
    rows: [{ weekdays: [wd], slots: [] }],
    startsOn,
    ends: { type: 'never' },
    exceptions: [],
  };
}

function CompactBuilder({
  value,
  onChange,
  disabled,
}: {
  value: RecurrenceRule;
  onChange: (rule: RecurrenceRule | null) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation('drawer');
  const advanced = value.preset === 'advanced' && value.rows && value.rows.length > 0;
  const weekdays = value.rows?.[0]?.weekdays ?? [];

  return (
    <div className="dr-repbuilder" style={{ flex: 1, minWidth: 0, width: '100%' }}>
      {advanced ? (
        <>
          <div className="dr-repbuilder__line">
            <span>{t('routine.repeatEvery')}</span>
            <IntervalInput value={value.interval} onChange={(n) => onChange(setRuleInterval(value, n))} disabled={disabled} />
            <Select
              style={{ width: 92 }}
              value="week"
              disabled={disabled}
              onChange={(e) => onChange(setRuleFreq(value, e.target.value as RecurrenceRule['freq']))}
            >
              <option value="week">{t('routine.week')}</option>
            </Select>
          </div>
          <RuleRowsEditor rows={value.rows ?? []} onChange={(rows) => onChange({ ...value, rows })} withSlots={false} disabled={disabled} />
          <EndsRow rule={value} onChange={onChange} disabled={disabled} />
          <Button variant="ghost" size="sm" onClick={() => onChange(null)} disabled={disabled}>
            {t('details.doesNotRepeat')}
          </Button>
        </>
      ) : (
        <>
          <div className="dr-repbuilder__line">
            <span>{t('details.repeat')}</span>
            <span className="chip chip--reason">
              {value.rows?.length ? rowsSummary(value.rows) : compactRuleLabel(value, (k, o) => String(t(k, o as Record<string, unknown>)))}
            </span>
          </div>
          <div className="dr-repbuilder__line">
            <span>{t('routine.repeatEvery')}</span>
            <IntervalInput value={value.interval} onChange={(n) => onChange(setRuleInterval(value, n))} disabled={disabled} />
            <Select
              style={{ width: 92 }}
              value={value.freq}
              disabled={disabled}
              onChange={(e) => onChange(setRuleFreq(value, e.target.value as RecurrenceRule['freq']))}
            >
              <option value="daily">{t('routine.day')}</option>
              <option value="weekly">{t('routine.week')}</option>
              <option value="monthly">{t('routine.month')}</option>
              <option value="yearly">{t('routine.year')}</option>
            </Select>
          </div>
          {value.freq === 'weekly' && (
            <div className="dr-repbuilder__line">
              <span>{t('details.on')}</span>
              <WeekdayChips
                value={weekdays}
                onChange={(wds) => onChange(setRuleWeekdays(value, wds))}
                disabled={disabled}
              />
            </div>
          )}
          {value.freq === 'monthly' && (
            <div className="dr-repbuilder__line">
              <span>{t('details.monthlyOnDay')}</span>
              <MonthDaySelect
                value={value.monthly?.mode === 'day' ? value.monthly.day : 1}
                onChange={(day) => onChange({ ...value, monthly: { mode: 'day', day } })}
                disabled={disabled}
              />
            </div>
          )}
          {value.freq === 'yearly' && (
            <div className="dr-repbuilder__line">
              <span>{t('details.yearlyOn')}</span>
              <YearlySelect
                month={value.yearly?.month ?? 1}
                day={value.yearly?.day ?? 1}
                onChange={(month, day) => onChange({ ...value, yearly: { month, day } })}
                disabled={disabled}
              />
            </div>
          )}
          <EndsRow rule={value} onChange={onChange} disabled={disabled} />
          <div className="dr-repbuilder__line">
            <span>{t('details.startsOn')}</span>
            <StartsInput
              startsOn={value.startsOn}
              onChange={(d) => onChange(setRuleStartsOn(value, d))}
              disabled={disabled}
            />
            <Button variant="ghost" size="sm" onClick={() => onChange(null)} disabled={disabled}>
              {t('details.doesNotRepeat')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function IntervalInput({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <span className="dr-num">
      <button type="button" aria-label="-" onClick={() => onChange(Math.max(1, value - 1))} disabled={disabled}>
        <svg className="i">
          <use href="#i-minus" />
        </svg>
      </button>
      <input value={value} aria-label="Interval" inputMode="numeric" disabled={disabled} onChange={(e) => onChange(Math.max(1, Number(e.target.value)))} />
      <button type="button" aria-label="+" onClick={() => onChange(value + 1)} disabled={disabled}>
        <svg className="i">
          <use href="#i-plus" />
        </svg>
      </button>
    </span>
  );
}

function EndsRow({
  rule,
  onChange,
  disabled,
}: {
  rule: RecurrenceRule;
  onChange: (rule: RecurrenceRule) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation('drawer');
  return (
    <div className="dr-repbuilder__line">
      <span>{t('details.ends')}</span>
      <EndsEditor ends={rule.ends} onChange={(ends) => onChange(setRuleEnds(rule, ends))} disabled={disabled} />
    </div>
  );
}

function MonthDaySelect({ value, onChange, disabled }: { value: number; onChange: (day: number) => void; disabled?: boolean }) {
  return (
    <Select style={{ width: 92 }} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
        <option key={d} value={d}>
          {d}
        </option>
      ))}
    </Select>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function YearlySelect({
  month,
  day,
  onChange,
  disabled,
}: {
  month: number;
  day: number;
  onChange: (month: number, day: number) => void;
  disabled?: boolean;
}) {
  return (
    <span className="dr-inline">
      <Select style={{ width: 84 }} value={month} disabled={disabled} onChange={(e) => onChange(Number(e.target.value), day)}>
        {MONTHS.map((m, i) => (
          <option key={m} value={i + 1}>
            {m}
          </option>
        ))}
      </Select>
      <Select style={{ width: 72 }} value={day} disabled={disabled} onChange={(e) => onChange(month, Number(e.target.value))}>
        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </Select>
    </span>
  );
}

function StartsInput({
  startsOn,
  onChange,
  disabled,
}: {
  startsOn: LocalDate;
  onChange: (d: LocalDate) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation('drawer');
  const [text, setText] = useState(startsOn);
  return (
    <input
      className="input"
      style={{ width: 110 }}
      value={text}
      aria-label={t('routine.starts')}
      disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) onChange(e.target.value as LocalDate);
      }}
    />
  );
}

export type { RecurrenceRow };
