// Collapsed night strip: sticky toggle with a dot per column
// that has night-placed items; click expands the night zone.
import type { PaletteColor } from '@prime/contracts';
import { formatLocalTime } from '@prime/core';
import { Icon } from '../../../ui/index.ts';
import { useTranslation } from 'react-i18next';

export interface NightDot {
  color: PaletteColor;
  title: string;
}

interface Props {
  nightFrom: string;
  nightTo: string;
  dots: NightDot[];
  expanded: boolean;
  onToggle: () => void;
  hour12: boolean;
}

export function NightStrip({ nightFrom, nightTo, dots, expanded, onToggle, hour12 }: Props) {
  const { t } = useTranslation('calendar');
  const label = t('night.strip', {
    from: formatLocalTime(nightFrom, hour12),
    to: formatLocalTime(nightTo, hour12),
  });
  return (
    <button
      type="button"
      className="night-strip"
      aria-expanded={expanded}
      aria-label={expanded ? t('night.collapse') : t('night.expand')}
      onClick={onToggle}
    >
      <Icon name="moon" />
      <span className="night-strip__label">{label}</span>
      {dots.length > 0 && (
        <span className="night-strip__dots">
          {dots.slice(0, 8).map((d, i) => (
            <span key={`${d.title}-${i}`} className={`dot c-${d.color}`} title={d.title} />
          ))}
        </span>
      )}
      <Icon name={expanded ? 'chevron-up' : 'chevron-down'} className="i night-strip__chev" />
    </button>
  );
}
