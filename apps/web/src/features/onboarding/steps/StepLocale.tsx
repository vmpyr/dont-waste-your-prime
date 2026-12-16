// Step 1 · Time & locale: timezone (auto-detect), time format, week start.
// Auto = browser locale: hour12/weekStart stay null until set explicitly.
import { useTranslation } from 'react-i18next';
import type { TimeZone } from '@prime/contracts';
import { Segmented } from '../../../ui/index.ts';
import { TimezoneSelect } from '../../settings/TimezoneSelect.tsx';
import { hour12ToPatch, weekStartToPatch, type Hour12Choice, type WeekStartChoice } from '../../settings/locale.ts';

export interface StepLocaleValue {
  timezone: string;
  hour12: Hour12Choice;
  weekStart: WeekStartChoice;
}

interface StepLocaleProps {
  value: StepLocaleValue;
  onChange: (v: StepLocaleValue) => void;
}

export function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function StepLocale({ value, onChange }: StepLocaleProps) {
  const { t } = useTranslation('onboarding');
  // `null` = auto (browser); the timezone starts as the browser default with a
  // "Detected" chip that disappears once the user picks another zone.
  const detected = value.timezone === detectBrowserTimezone();

  return (
    <>
      <div className="field">
        <label className="field__label">{t('step.locale.timezone')}</label>
        <TimezoneSelect
          variant="ob"
          value={value.timezone}
          detected={detected}
          onChange={(tz) => onChange({ ...value, timezone: tz })}
        />
        <span className="field__help">{t('step.locale.timezoneHelp')}</span>
      </div>
      <div className="field">
        <label className="field__label">{t('step.locale.timeFormat')}</label>
        <Segmented<Hour12Choice>
          value={value.hour12}
          options={[
            { value: 'auto', label: t('step.locale.auto') },
            { value: 'hour24', label: t('step.locale.hour24') },
            { value: 'hour12', label: t('step.locale.hour12') },
          ]}
          onChange={(hour12) => onChange({ ...value, hour12 })}
        />
      </div>
      <div className="field">
        <label className="field__label">{t('step.locale.weekStart')}</label>
        <select className="select" value={String(value.weekStart)} onChange={(e) => onChange({ ...value, weekStart: parseWeekStart(e.target.value) })}>
          <option value="auto">{t('step.locale.auto')}</option>
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <option key={d} value={d}>
              {t(`step.locale.${['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'][d - 1]}`)}
            </option>
          ))}
        </select>
        <span className="field__help">{t('step.locale.weekStartHelp')}</span>
      </div>
    </>
  );
}

function parseWeekStart(v: string): WeekStartChoice {
  if (v === 'auto') return 'auto';
  const n = Number(v);
  return (n >= 1 && n <= 7 ? n : 1) as WeekStartChoice;
}

/** Settings patch from the locale step (Auto → explicit nulls). */
export function localeToPatch(v: StepLocaleValue): { timezone?: TimeZone } & ReturnType<typeof hour12ToPatch> & ReturnType<typeof weekStartToPatch> {
  return {
    timezone: v.timezone,
    ...hour12ToPatch(v.hour12),
    ...weekStartToPatch(v.weekStart),
  };
}