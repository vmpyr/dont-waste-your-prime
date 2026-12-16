// Renders note-template fields bound to template values (Notes tab,
// completion preview, and the completion popover later).
import { useTranslation } from 'react-i18next';
import type { TemplateField, TemplateValues } from '@prime/contracts';
import { Checkbox, ChipSelect, Input, Select } from '../../ui/index.ts';
import { DurationInput } from '../../ui/index.ts';
import { StarRating } from './bits.tsx';

export interface TemplateFieldsProps {
  fields: TemplateField[];
  values: TemplateValues;
  onChange: (values: TemplateValues) => void;
  disabled?: boolean;
}

export function TemplateFields({ fields, values, onChange, disabled = false }: TemplateFieldsProps) {
  const { t } = useTranslation('drawer');
  if (fields.length === 0) return null;

  function set(id: string, value: unknown): void {
    onChange({ ...values, [id]: value });
  }

  return (
    <div className="dr-tplfields">
      {fields.map((field) => (
        <div key={field.id} className="dr-tplfield">
          <label className="dr-tplfield__label">
            {field.label || t('routine.fieldTypes.text')}
            {field.required ? ' *' : ''}
          </label>
          <TemplateFieldControl field={field} value={values[field.id]} onChange={(v) => set(field.id, v)} disabled={disabled} />
        </div>
      ))}
    </div>
  );
}

function TemplateFieldControl({
  field,
  value,
  onChange,
  disabled,
}: {
  field: TemplateField;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
}) {
  switch (field.type) {
    case 'text':
      return (
        <Input
          className="input"
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'long_text':
      return (
        <textarea
          className="textarea"
          rows={3}
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'number':
      return (
        <span className="dr-inline">
          <Input
            className="input"
            style={{ width: 96 }}
            type="number"
            value={typeof value === 'number' ? value : ''}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          />
          {field.unit && <span className="fs-12 text-3">{field.unit}</span>}
        </span>
      );
    case 'select':
      return (
        <Select
          className="select"
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="" />
          {field.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </Select>
      );
    case 'multi_select':
      return (
        <ChipSelect
          multi
          value={(Array.isArray(value) ? value : []) as never}
          onChange={(next) => onChange(next ?? [])}
          options={field.options.map((opt) => ({ value: opt, label: opt }))}
        />
      );
    case 'checkbox':
      return <Checkbox checked={value === true} onChange={onChange} label={field.label} disabled={disabled} />;
    case 'rating':
      return <StarRating value={typeof value === 'number' ? value : 0} onChange={(n) => onChange(n)} />;
    case 'duration':
      return (
        <DurationInput
          className="input"
          style={{ width: 96 }}
          value={typeof value === 'number' ? value : 0}
          onChange={onChange}
          disabled={disabled}
        />
      );
  }
}
