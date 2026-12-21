import { describe, expect, it } from 'vitest';
import { PALETTE_COLORS, type HexColor } from '@prime/contracts';
import {
  PALETTE_HEX,
  blockColorProps,
  colorProps,
  hexToHsv,
  hsvToHex,
  isHexColor,
  isPresetColor,
  normalizeHex,
  projectColorProps,
  resolveHex,
} from './color.ts';

describe('color predicates', () => {
  it('recognizes all preset colors', () => {
    for (const color of PALETTE_COLORS) {
      expect(isPresetColor(color)).toBe(true);
    }
    expect(isPresetColor('chartreuse')).toBe(false);
  });

  it('recognizes valid hex colors only', () => {
    expect(isHexColor('#FF5500')).toBe(true);
    expect(isHexColor('#ff5500')).toBe(true);
    expect(isHexColor('#fff')).toBe(false);
    expect(isHexColor('#GGGGGG')).toBe(false);
    expect(isHexColor('123456')).toBe(false);
  });

  it('maps presets to their exact token hex values', () => {
    expect(Object.keys(PALETTE_HEX)).toHaveLength(12);
    expect(PALETTE_HEX.red).toBe('#E5484D');
    expect(PALETTE_HEX.orange).toBe('#F76B15');
    expect(PALETTE_HEX.amber).toBe('#E2A336');
    expect(PALETTE_HEX.lime).toBe('#7CB518');
    expect(PALETTE_HEX.green).toBe('#30A46C');
    expect(PALETTE_HEX.teal).toBe('#12A594');
    expect(PALETTE_HEX.cyan).toBe('#05A2C2');
    expect(PALETTE_HEX.blue).toBe('#0090FF');
    expect(PALETTE_HEX.indigo).toBe('#3E63DD');
    expect(PALETTE_HEX.violet).toBe('#8E4EC6');
    expect(PALETTE_HEX.pink).toBe('#D6409F');
    expect(PALETTE_HEX.graphite).toBe('#7D7F89');
  });

  it('resolves preset names and uppercases custom hex', () => {
    expect(resolveHex('teal')).toBe('#12A594');
    expect(resolveHex('#ff5500' as HexColor)).toBe('#FF5500');
  });
});

describe('style props', () => {
  it('emits preset classes for presets', () => {
    expect(colorProps('teal')).toEqual({ className: 'c-teal' });
    expect(projectColorProps('teal')).toEqual({ className: 'p-teal' });
  });

  it('emits custom classes and variables for hex colors', () => {
    expect(colorProps('#ff5500')).toEqual({
      className: 'c-custom',
      style: { '--c': '#ff5500' },
    });
    expect(projectColorProps('#ff5500')).toEqual({
      className: '',
      style: { '--p': '#ff5500' },
    });
  });

  it('falls back to indigo for missing or invalid block color', () => {
    expect(colorProps(null)).toEqual({ className: 'c-indigo' });
    expect(colorProps(undefined)).toEqual({ className: 'c-indigo' });
    expect(colorProps('nope')).toEqual({ className: 'c-indigo' });
    expect(colorProps(123 as unknown as string)).toEqual({ className: 'c-indigo' });
    expect(projectColorProps(null)).toEqual({ className: '' });
    expect(projectColorProps('nope')).toEqual({ className: '' });
  });

  it('combines space and project color props', () => {
    expect(blockColorProps('indigo', 'orange')).toEqual({
      className: 'c-indigo p-orange',
    });
    expect(blockColorProps('#ff5500', 'orange')).toEqual({
      className: 'c-custom p-orange',
      style: { '--c': '#ff5500' },
    });
    expect(blockColorProps('indigo', '#00ff00')).toEqual({
      className: 'c-indigo',
      style: { '--p': '#00ff00' },
    });
    expect(blockColorProps('#ff5500', '#00ff00')).toEqual({
      className: 'c-custom',
      style: { '--c': '#ff5500', '--p': '#00ff00' },
    });
    expect(blockColorProps('teal')).toEqual({ className: 'c-teal' });
  });
});

describe('normalizeHex', () => {
  it('accepts 6-digit hex with or without # in any case', () => {
    expect(normalizeHex('#ff5500')).toBe('#FF5500');
    expect(normalizeHex('ff5500')).toBe('#FF5500');
    expect(normalizeHex('  #12Ab34  ')).toBe('#12AB34');
  });

  it('expands 3-digit shorthand', () => {
    expect(normalizeHex('#f50')).toBe('#FF5500');
    expect(normalizeHex('abc')).toBe('#AABBCC');
  });

  it('rejects invalid lengths and digits', () => {
    expect(normalizeHex('#fff0')).toBeNull();
    expect(normalizeHex('#GGGGGG')).toBeNull();
    expect(normalizeHex('12345')).toBeNull();
    expect(normalizeHex('')).toBeNull();
  });
});

describe('HSV conversions', () => {
  it('converts primary and secondary colors', () => {
    expect(hexToHsv('#FF0000')).toEqual({ h: 0, s: 1, v: 1 });
    expect(hexToHsv('#00FF00')).toEqual({ h: 120, s: 1, v: 1 });
    expect(hexToHsv('#0000FF')).toEqual({ h: 240, s: 1, v: 1 });
    expect(hexToHsv('#FFFFFF')).toEqual({ h: 0, s: 0, v: 1 });
    expect(hexToHsv('#000000')).toEqual({ h: 0, s: 0, v: 0 });
  });

  it('round-trips every palette preset exactly', () => {
    for (const color of PALETTE_COLORS) {
      const hex = PALETTE_HEX[color];
      const { h, s, v } = hexToHsv(hex);
      expect(hsvToHex(h, s, v)).toBe(hex);
    }
  });

  it('round-trips arbitrary hex values', () => {
    for (const hex of ['#FF5500', '#12A594', '#3E63DD', '#7D7F89', '#ABCDEF'] as HexColor[]) {
      const { h, s, v } = hexToHsv(hex);
      expect(hsvToHex(h, s, v)).toBe(hex);
    }
  });

  it('clamps out-of-range inputs and wraps hue', () => {
    expect(hsvToHex(360, 1, 1)).toBe('#FF0000');
    expect(hsvToHex(-60, 1, 1)).toBe('#FF00FF');
    expect(hsvToHex(120, 2, 2)).toBe('#00FF00');
    expect(hsvToHex(120, -1, -1)).toBe('#000000');
  });
});
