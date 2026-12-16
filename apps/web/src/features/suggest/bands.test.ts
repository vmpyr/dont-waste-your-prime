// Band class mapping and hover lookup.
import { describe, expect, it } from 'vitest';
import type { QualityBand, QualityBandKind } from '@prime/contracts';
import { bandAt, bandClass } from './bands.ts';

describe('bandClass', () => {
  it('maps every band kind to the shared .band-- class', () => {
    const kinds: QualityBandKind[] = ['good', 'ok', 'poor', 'break', 'blocked'];
    for (const kind of kinds) {
      expect(bandClass(kind)).toBe(`band--${kind}`);
    }
  });
});

describe('bandAt', () => {
  const bands: QualityBand[] = [
    { from: 0, to: 60_000, quality: 'good' },
    { from: 60_000, to: 120_000, quality: 'poor' },
  ];

  it('finds the band covering a hover instant', () => {
    expect(bandAt(bands, 30_000)?.quality).toBe('good');
    expect(bandAt(bands, 90_000)?.quality).toBe('poor');
  });

  it('returns undefined at a band boundary or gap', () => {
    expect(bandAt(bands, 120_000)).toBeUndefined();
  });

  it('returns undefined for an empty band list', () => {
    expect(bandAt([], 0)).toBeUndefined();
  });
});
