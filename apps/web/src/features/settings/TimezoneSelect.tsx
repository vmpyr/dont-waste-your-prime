// Searchable IANA timezone select (onboarding step 1 + settings), rendered as
// the `.ob-combo` / searchable popover with a live UTC offset chip.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, Popover } from '../../ui/index.ts';
import { timezoneOptions } from './locale.ts';

interface TimezoneSelectProps {
  value: string;
  onChange: (tz: string) => void;
  /** Shows the "Detected" chip while the value is the browser default. */
  detected?: boolean;
  /** Root class: 'ob-combo' (onboarding) or 'st-combo' (settings). */
  variant?: 'ob' | 'st';
}

export function TimezoneSelect({ value, onChange, detected = false, variant = 'ob' }: TimezoneSelectProps) {
  const { t } = useTranslation('settings');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const root = variant === 'ob' ? 'ob-combo' : 'st-combo';
  const valueClass = variant === 'ob' ? 'ob-combo__value' : 'st-combo__value';
  const chipClass = variant === 'ob' ? 'ob-combo__chip' : 'st-combo__chip';
  const listClass = variant === 'ob' ? 'au-tzlist' : 'st-tzlist';
  const itemClass = variant === 'ob' ? 'au-tzlist__item' : 'st-tzlist__item';
  const offsetClass = variant === 'ob' ? 'au-tzlist__offset' : 'st-tzlist__offset';

  const options = useMemo(() => {
    const all = timezoneOptions();
    if (!query.trim()) return all;
    const q = query.trim().toLowerCase();
    return all.filter((o) => o.id.toLowerCase().includes(q) || o.label.toLowerCase().includes(q));
  }, [query]);

  const current = timezoneOptions().find((o) => o.id === value);

  return (
    <Popover
      placement="bottom-start"
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setQuery('');
      }}
      trigger={
        <button type="button" className={root} onClick={() => setOpen(true)}>
          <Icon name="search" />
          <span className={valueClass}>{current?.label ?? value}</span>
          {detected && <span className={chipClass}>{t('timezones.detected')}</span>}
          <Icon name="chevron-down" />
        </button>
      }
      content={
        <div className={listClass}>
          <input
            className="input"
            placeholder={t('timezones.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div style={{ marginTop: 6 }}>
            {options.slice(0, 60).map((o) => (
              <button
                key={o.id}
                type="button"
                className={[itemClass, o.id === value && 'is-active'].filter(Boolean).join(' ')}
                onClick={() => {
                  onChange(o.id);
                  setOpen(false);
                }}
              >
                <span>{o.id}</span>
                <span className={offsetClass}>UTC{o.offset}</span>
              </button>
            ))}
          </div>
        </div>
      }
    />
  );
}
