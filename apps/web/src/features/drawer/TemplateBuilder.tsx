// Routine note-template builder: field rows (grip, icon, label, type),
// add-field menu, type-specific config, and a completion preview.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TemplateField } from '@prime/contracts';
import { Button, IconButton, Input, Popover, Select, Switch } from '../../ui/index.ts';
import { Icon, type IconName } from '../../icons/sprite.tsx';
import { TemplateFields } from './TemplateFields.tsx';
import { addField, moveField, removeField, updateField, type TemplateFieldType } from './template.ts';

const FIELD_TYPES: TemplateFieldType[] = [
  'text',
  'long_text',
  'number',
  'select',
  'multi_select',
  'checkbox',
  'rating',
  'duration',
];

const TYPE_ICONS: Record<TemplateFieldType, IconName> = {
  text: 'edit',
  long_text: 'note',
  number: 'hash',
  select: 'list',
  multi_select: 'layers',
  checkbox: 'check',
  rating: 'star',
  duration: 'hourglass',
};

export interface TemplateBuilderProps {
  fields: TemplateField[];
  onChange: (fields: TemplateField[]) => void;
  /** Live preview of the template values editor. */
  previewValues: Record<string, unknown>;
  onPreviewValuesChange: (values: Record<string, unknown>) => void;
  disabled?: boolean;
}

export function TemplateBuilder({
  fields,
  onChange,
  previewValues,
  onPreviewValuesChange,
  disabled = false,
}: TemplateBuilderProps) {
  const { t } = useTranslation('drawer');
  const [menuOpen, setMenuOpen] = useState(false);

  function update(index: number, patch: Partial<TemplateField>): void {
    onChange(updateField(fields, index, patch));
  }

  function move(index: number, dir: -1 | 1): void {
    onChange(moveField(fields, index, dir));
  }

  return (
    <div>
      <div className="dr-tpl">
        {fields.map((field, index) => (
          <div key={field.id} className="dr-tpl__row">
            <span className="dr-tpl__grip">
              <Icon name="grip-vertical" />
            </span>
            <span className="dr-tpl__icon">
              <Icon name={TYPE_ICONS[field.type] ?? 'edit'} />
            </span>
            <Input
              className="input"
              value={field.label}
              aria-label={t('routine.fieldLabel')}
              disabled={disabled}
              onChange={(e) => update(index, { label: e.target.value })}
            />
            <Select
              className="select"
              value={field.type}
              disabled={disabled}
              onChange={(e) => update(index, { type: e.target.value as TemplateFieldType })}
            >
              {FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`routine.fieldTypes.${type}`)}
                </option>
              ))}
            </Select>
            {field.type === 'number' && (
              <Input
                className="input"
                style={{ width: 72 }}
                value={field.unit ?? ''}
                placeholder={t('routine.unit')}
                disabled={disabled}
                onChange={(e) => update(index, { unit: e.target.value })}
              />
            )}
            {(field.type === 'select' || field.type === 'multi_select') && (
              <OptionsEditor field={field} onChange={(options) => update(index, { options })} disabled={disabled} />
            )}
            <span className="dr-inline" title={t('routine.required')}>
              <Switch checked={!!field.required} onChange={(required) => update(index, { required })} label={t('routine.required')} />
            </span>
            <IconButton
              icon="chevron-up"
              size="sm"
              label=""
              onClick={() => move(index, -1)}
              disabled={disabled || index === 0}
            />
            <IconButton
              icon="chevron-down"
              size="sm"
              label=""
              onClick={() => move(index, 1)}
              disabled={disabled || index === fields.length - 1}
            />
            <IconButton icon="x" size="sm" label={t('routine.removeField')} onClick={() => onChange(removeField(fields, index))} disabled={disabled} />
          </div>
        ))}
        <span className="dr-tpl__add">
          <Popover
            open={menuOpen}
            onOpenChange={setMenuOpen}
            placement="bottom-start"
            trigger={
              <Button variant="secondary" size="sm" disabled={disabled}>
                <Icon name="plus" />
                {t('routine.addField')}
              </Button>
            }
            content={
              <div className="menu" role="menu">
                {FIELD_TYPES.map((type) => (
                  <button
                    key={type}
                    className="menu__item"
                    role="menuitem"
                    onClick={() => {
                      onChange(addField(fields, type));
                      setMenuOpen(false);
                    }}
                  >
                    <Icon name={TYPE_ICONS[type] ?? 'edit'} />
                    {t(`routine.fieldTypes.${type}`)}
                  </button>
                ))}
              </div>
            }
          />
        </span>
      </div>
      {fields.length > 0 && (
        <div className="dr-tpl__preview">
          <span className="fs-12 text-3">{t('routine.howItLooks')}</span>
          <TemplateFields fields={fields} values={previewValues} onChange={onPreviewValuesChange} />
        </div>
      )}
    </div>
  );
}

function OptionsEditor({
  field,
  onChange,
  disabled,
}: {
  field: Extract<TemplateField, { type: 'select' | 'multi_select' }>;
  onChange: (options: string[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation('drawer');
  function set(index: number, value: string): void {
    onChange(field.options.map((o, i) => (i === index ? value : o)));
  }
  return (
    <span className="dr-inline" style={{ gap: 4, flexWrap: 'wrap' }}>
      {field.options.map((option, i) => (
        <span key={i} className="dr-inline">
          <Input
            className="input"
            style={{ width: 84 }}
            value={option}
            placeholder={t('routine.optionPlaceholder')}
            disabled={disabled}
            onChange={(e) => set(i, e.target.value)}
          />
          <IconButton icon="x" size="sm" label="" onClick={() => onChange(field.options.filter((_, j) => j !== i))} disabled={disabled || field.options.length <= 1} />
        </span>
      ))}
      <Button variant="ghost" size="sm" onClick={() => onChange([...field.options, ''])} disabled={disabled}>
        <Icon name="plus" />
      </Button>
    </span>
  );
}
