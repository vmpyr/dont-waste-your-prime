// Drag-hint band helpers: class mapping and hover lookup (pure).
import type { QualityBand, QualityBandKind } from '@prime/contracts';

/** `band--good` | `band--blocked` … for the shared .band styles. */
export function bandClass(kind: QualityBandKind): string {
  return `band--${kind}`;
}

/** The band covering instant `from` (the hovered drop position). */
export function bandAt(bands: QualityBand[], from: number): QualityBand | undefined {
  return bands.find((b) => from >= b.from && from < b.to);
}
