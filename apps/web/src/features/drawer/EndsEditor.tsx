// "Ends" editor: Never / On date / After N.
import { useTranslation } from 'react-i18next';
import type { Ends, LocalDate } from '@prime/contracts';
import { DateInput, Input, Select } from '../../ui/index.ts';

export function EndsEditor({
  ends,
  onChange,
  disabled = false,
}: {
  ends: Ends;
  onChange: (ends: Ends) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation('drawer');
  return (
    <div className="dr-inline" style={{ gap: 6, flexWrap: 'wrap' }}>
      <Select
        style={{ width: 112 }}
        value={ends.type}
        disabled={disabled}
        onChange={(e) => {
          const type = e.target.value;
          if (type === 'never') onChange({ type: 'never' });
          else if (type === 'on') onChange({ type: 'on', date: today() });
          else onChange({ type: 'after', count: ends.type === 'after' ? ends.count : 10 });
        }}
      >
        <option value="never">{t('common.never')}</option>
        <option value="on">{t('routine.endsOnDate')}</option>
        <option value="after">{t('routine.endsAfter')}</option>
      </Select>
      {ends.type === 'on' && (
        <DateInput value={ends.date} onChange={(date) => onChange({ type: 'on', date })} />
      )}
      {ends.type === 'after' && (
        <span className="dr-inline">
          <Input
            className="input"
            style={{ width: 56 }}
            type="number"
            min={1}
            value={ends.count}
            aria-label={t('routine.endsAfter')}
            disabled={disabled}
            onChange={(e) => onChange({ type: 'after', count: Math.max(1, Number(e.target.value)) })}
          />
          <span className="text-3">{t('routine.occurrences')}</span>
        </span>
      )}
    </div>
  );
}

function today(): LocalDate {
  return Temporal.Now.plainDateISO().toString() as LocalDate;
}
