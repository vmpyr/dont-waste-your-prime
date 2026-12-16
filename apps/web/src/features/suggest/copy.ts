// Reason-chip and unfit-reason copy helpers. Pure: take an i18next `t` so the
// same copy renders in React (ReasonChips) and outside React (drag label).
import type { QualityBandKind, ReasonChip, UnfitReason } from '@prime/contracts';
import type { TFunction } from 'i18next';
import { formatDuration } from '@prime/core';

/** Localized text for one suggestion reason chip. */
export function renderReasonChip(chip: ReasonChip, t: TFunction): string {
  switch (chip.code) {
    case 'before_deadline':
      return t('reason.before_deadline', { day: chip.params.day });
    case 'target_deficit': {
      const min = typeof chip.params.deficitMin === 'number' ? chip.params.deficitMin : 0;
      return t('reason.target_deficit', { name: chip.params.name, hours: formatDuration(min) });
    }
    case 'preferred_window':
      return t('reason.preferred_window');
    case 'productive_time':
      return t('reason.productive_time');
    case 'near_break':
      return t('reason.near_break');
    case 'fits_gap':
      return t('reason.fits_gap');
  }
}

/** True when the chip carries the warning tint (near a learned break). */
export function isWarnReason(chip: ReasonChip): boolean {
  return chip.code === 'near_break';
}

/** Localized text for a "couldn't fit" reason. */
export function unfitReasonCopy(reason: UnfitReason, t: TFunction): string {
  return t(`unfit.${reason}`);
}

/** Drag floating-label suffix: "Good · Before deadline Fri". */
export function dragAnnotatorText(
  kind: QualityBandKind,
  chip: ReasonChip | null,
  t: TFunction,
): string {
  const quality = t(`drag.quality.${kind}`);
  return chip ? `${quality} · ${renderReasonChip(chip, t)}` : quality;
}
