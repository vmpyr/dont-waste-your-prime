// All-day lane chips + deadline markers .
import type { PaletteColor } from '@prime/contracts';
import { Icon, type IconName } from '../../../ui/index.ts';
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
  return (
    <button
      type="button"
      className={['ad-chip', `c-${color}`, projectColor && `p-${projectColor}`, done && 'is-done']
        .filter(Boolean)
        .join(' ')}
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
  return (
    <button
      type="button"
      className={`ad-deadline c-${color}`}
      aria-label={t('allDay.due', { title })}
      onClick={onOpen}
    >
      <Icon name="flag" />
      <span className="ad-deadline__title">{t('allDay.due', { title })}</span>
    </button>
  );
}
