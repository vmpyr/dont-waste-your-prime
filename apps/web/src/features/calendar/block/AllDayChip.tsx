// All-day lane chips + deadline markers .
import type { PaletteColor } from '@prime/contracts';
import { Icon, type IconName } from '../../../ui/index.ts';
import { blockColorProps, colorProps } from '../../../lib/color.ts';
import { useTranslation } from 'react-i18next';

interface ChipProps {
  title: string;
  icon?: IconName;
  color: PaletteColor;
  projectColor: PaletteColor | null;
  done?: boolean;
  onOpen: () => void;
}

export function AllDayChip({ title, icon, color, projectColor, done, onOpen }: ChipProps) {
  const { t } = useTranslation('calendar');
  const cp = blockColorProps(color, projectColor);
  return (
    <button
      type="button"
      className={['ad-chip', cp.className, done && 'is-done'].filter(Boolean).join(' ')}
      style={cp.style}
      aria-label={t('allDay.open', { title })}
      onClick={onOpen}
    >
      {icon && <Icon name={icon} />}
      <span className="ad-chip__title">{title}</span>
    </button>
  );
}

interface DeadlineProps {
  title: string;
  color: PaletteColor;
  onOpen: () => void;
}

export function DeadlineMarker({ title, color, onOpen }: DeadlineProps) {
  const { t } = useTranslation('calendar');
  const cp = colorProps(color);
  return (
    <button
      type="button"
      className={['ad-deadline', cp.className].filter(Boolean).join(' ')}
      style={cp.style}
      aria-label={t('allDay.due', { title })}
      onClick={onOpen}
    >
      <Icon name="flag" />
      <span className="ad-deadline__title">{t('allDay.due', { title })}</span>
    </button>
  );
}
