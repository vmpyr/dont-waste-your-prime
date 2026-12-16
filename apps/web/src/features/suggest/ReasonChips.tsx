// Reason-chip row for suggest slots and plan proposals.
import type { ReasonChip } from '@prime/contracts';
import { useTranslation } from 'react-i18next';
import { Icon, type IconName } from '../../ui/index.ts';
import { isWarnReason, renderReasonChip } from './copy.ts';

const REASON_ICONS: Record<ReasonChip['code'], IconName> = {
  before_deadline: 'flag',
  target_deficit: 'bar-chart',
  preferred_window: 'target',
  productive_time: 'sun',
  near_break: 'moon',
  fits_gap: 'clock',
};

export function ReasonChips({ chips }: { chips: ReasonChip[] }) {
  const { t } = useTranslation('suggest');
  return (
    <>
      {chips.map((chip, i) => (
        <span
          key={i}
          className={['chip', 'chip--reason', isWarnReason(chip) && 'chip--reason--warn'].filter(Boolean).join(' ')}
        >
          <Icon name={REASON_ICONS[chip.code]} />
          {renderReasonChip(chip, t)}
        </span>
      ))}
    </>
  );
}
