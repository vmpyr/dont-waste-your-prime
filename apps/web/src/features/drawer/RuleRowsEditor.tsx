// Rule-rows editor: weekday rows × time slots.
// Emits RecurrenceRow[]; validation mirrors drawers.html (s21-validation).
import { useTranslation } from 'react-i18next';
import type { RecurrenceRow, Slot } from '@prime/contracts';
import { Icon } from '../../icons/sprite.tsx';
import { Button, IconButton, TimeInput } from '../../ui/index.ts';
import { WeekdayChips } from './bits.tsx';
import { overlappingSlots, validateRows } from './recurrence.ts';

export interface RuleRowsEditorProps {
  rows: RecurrenceRow[];
  onChange: (rows: RecurrenceRow[]) => void;
  /** Events carry no time slots (slots stay empty). */
  withSlots?: boolean;
  /** Hide the per-row delete/add affordances (preset mode). */
  locked?: boolean;
  /** Presets that express weekdays elsewhere (monthly/yearly): no chips row. */
  hideWeekdays?: boolean;
  disabled?: boolean;
}

export function RuleRowsEditor({ rows, onChange, withSlots = true, locked = false, hideWeekdays = false, disabled = false }: RuleRowsEditorProps) {
  const { t } = useTranslation('drawer');
  const errors = hideWeekdays
    ? rows.map((r) => ({ weekdayRequired: false, slotErrors: r.slots.map((s) => s.end <= s.start) }))
    : validateRows(rows);

  function updateRow(index: number, next: RecurrenceRow): void {
    onChange(rows.map((r, i) => (i === index ? next : r)));
  }

  function updateSlot(index: number, slotIndex: number, next: Slot): void {
    const row = rows[index];
    if (!row) return;
    updateRow(index, { ...row, slots: row.slots.map((s, i) => (i === slotIndex ? next : s)) });
  }

  function addSlot(index: number): void {
    const row = rows[index];
    if (!row) return;
    updateRow(index, { ...row, slots: [...row.slots, { start: '09:00', end: '10:00' }] });
  }

  function removeSlot(index: number, slotIndex: number): void {
    const row = rows[index];
    if (!row) return;
    updateRow(index, { ...row, slots: row.slots.filter((_, i) => i !== slotIndex) });
  }

  return (
    <div>
      {rows.map((row, index) => {
        const err = errors[index];
        const warn = withSlots && overlappingSlots(row.slots);
        return (
          <div key={index} className={['dr-rule-row', err?.weekdayRequired || err?.slotErrors.some(Boolean) ? 'is-error' : ''].filter(Boolean).join(' ')}>
            <div className="dr-rule-row__head">
              {!hideWeekdays && (
                <WeekdayChips
                  value={row.weekdays}
                  onChange={(weekdays) => updateRow(index, { ...row, weekdays })}
                  error={err?.weekdayRequired}
                  disabled={disabled}
                />
              )}
              {!locked && (
                <IconButton
                  icon="trash"
                  size="sm"
                  label={t('routine.removeRuleRow')}
                  onClick={() => onChange(rows.filter((_, i) => i !== index))}
                  disabled={disabled}
                />
              )}
            </div>
            {withSlots && (
              <div className="dr-rule-row__slots">
                {row.slots.map((slot, slotIndex) => (
                  <div key={slotIndex} className="dr-slot">
                    <TimeInput
                      value={slot.start}
                      onChange={(start) => updateSlot(index, slotIndex, { ...slot, start })}
                      aria-label={t('details.start')}
                      disabled={disabled}
                    />
                    <span className="text-3">–</span>
                    <TimeInput
                      value={slot.end}
                      onChange={(end) => updateSlot(index, slotIndex, { ...slot, end })}
                      aria-label={t('details.end')}
                      disabled={disabled}
                    />
                    {!locked && (
                      <IconButton
                        icon="x"
                        size="sm"
                        label={t('routine.removeSlot')}
                        onClick={() => removeSlot(index, slotIndex)}
                        disabled={disabled}
                      />
                    )}
                  </div>
                ))}
                {!locked && (
                  <Button variant="ghost" size="sm" className="dr-addslot" onClick={() => addSlot(index)} disabled={disabled}>
                    <Icon name="plus" />
                    {t('routine.addTime')}
                  </Button>
                )}
              </div>
            )}
            {err?.weekdayRequired && (
              <div className="dr-rule-row__err">
                <Icon name="alert-circle" />
                {t('errors.weekdayRequired')}
              </div>
            )}
            {err?.slotErrors.map((bad, i) =>
              bad ? (
                <div key={i} className="dr-slot__err">
                  <Icon name="alert-circle" />
                  {t('errors.endAfterStart')}
                </div>
              ) : null,
            )}
            {warn && (
              <div className="banner banner--warning dr-slotwarn">
                <Icon name="alert-triangle" />
                <div className="banner__body">{t('routine.slotsOverlap')}</div>
              </div>
            )}
          </div>
        );
      })}
      {!locked && (
        <Button
          variant="ghost"
          size="sm"
          className="dr-addslot"
          style={{ marginTop: 8 }}
          onClick={() => onChange([...rows, { weekdays: [], slots: withSlots ? [{ start: '09:00', end: '10:00' }] : [] }])}
          disabled={disabled}
        >
          <Icon name="plus" />
          {t('routine.addRuleRow')}
        </Button>
      )}
    </div>
  );
}
