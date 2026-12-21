// Night controls: the top-bar toggle shown when sleep hours are expanded and
// the inline strip rendered inside the grid when sleep hours are collapsed.
import type { PaletteColor } from '@prime/contracts';
import { formatLocalTime } from '@prime/core';
import { Icon } from '../../../ui/index.ts';
import { colorProps } from '../../../lib/color.ts';
import { useTranslation } from 'react-i18next';
import { minutesToTime } from '../data.ts';

export interface NightDot {
  color: PaletteColor;
  title: string;
}

interface NightStripProps {
  label: string;
  dots: NightDot[];
  expanded: boolean;
  onToggle: () => void;
}

export function NightStrip({ label, dots, expanded, onToggle }: NightStripProps) {
  const { t } = useTranslation('calendar');
  return (
    <button
      type="button"
      className="night-strip"
      aria-expanded={expanded}
      aria-label={expanded ? t('night.collapseAction') : t('night.expand')}
      onClick={onToggle}
    >
      <Icon name="moon" />
      <span className="night-strip__label">{label}</span>
      {dots.length > 0 && (
        <span className="night-strip__dots" title={t('night.dot', { count: dots.length })}>
          {dots.slice(0, 8).map((d, i) => {
            const cp = colorProps(d.color);
            return (
              <span
                key={`${d.title}-${i}`}
                className={['dot', cp.className].filter(Boolean).join(' ')}
                style={cp.style}
                title={d.title}
              />
            );
          })}
        </span>
      )}
      <Icon name={expanded ? 'chevron-up' : 'chevron-down'} className="i night-strip__chev" />
    </button>
  );
}

interface SleepStripProps {
  fromMin: number;
  toMin: number;
  topPx: number;
  heightPx: number;
  dots: NightDot[];
  onToggle: () => void;
  hour12: boolean;
}

export function SleepStrip({
  fromMin,
  toMin,
  topPx,
  heightPx,
  dots,
  onToggle,
  hour12,
}: SleepStripProps) {
  const { t } = useTranslation('calendar');
  const label = t('night.sleepStrip', {
    from: formatLocalTime(minutesToTime(fromMin), hour12),
    to: formatLocalTime(minutesToTime(toMin), hour12),
  });
  return (
    <button
      type="button"
      className="cal-sleep-strip"
      style={{ top: `${topPx}px`, height: `${heightPx}px` }}
      aria-expanded={false}
      aria-label={t('night.expand')}
      onClick={onToggle}
    >
      <Icon name="moon" />
      <span className="night-strip__label">{label}</span>
      {dots.length > 0 && (
        <span className="night-strip__dots" title={t('night.dot', { count: dots.length })}>
          {dots.slice(0, 8).map((d, i) => {
            const cp = colorProps(d.color);
            return (
              <span
                key={`${d.title}-${i}`}
                className={['dot', cp.className].filter(Boolean).join(' ')}
                style={cp.style}
                title={d.title}
              />
            );
          })}
        </span>
      )}
      <Icon name="chevron-down" className="i night-strip__chev" />
    </button>
  );
}
