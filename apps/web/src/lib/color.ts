// Color helpers shared by display call sites and the custom color picker.
import type { CSSProperties } from 'react';
import {
  HEX_COLOR_RE,
  PALETTE_COLORS,
  type HexColor,
  type PaletteColor,
  type PresetPaletteColor,
} from '@prime/contracts';

/** Canonical hex values for the 12 palette presets (mirrors tokens.css). */
export const PALETTE_HEX: Record<PresetPaletteColor, HexColor> = {
  red: '#E5484D',
  orange: '#F76B15',
  amber: '#E2A336',
  lime: '#7CB518',
  green: '#30A46C',
  teal: '#12A594',
  cyan: '#05A2C2',
  blue: '#0090FF',
  indigo: '#3E63DD',
  violet: '#8E4EC6',
  pink: '#D6409F',
  graphite: '#7D7F89',
};

export function isPresetColor(c: string): c is PresetPaletteColor {
  return (PALETTE_COLORS as readonly string[]).includes(c);
}

export function isHexColor(c: string): c is HexColor {
  return HEX_COLOR_RE.test(c);
}

/** Preset name → palette hex; custom hex → uppercase #RRGGBB. */
export function resolveHex(c: PaletteColor): HexColor {
  if (isPresetColor(c)) return PALETTE_HEX[c];
  return c.toUpperCase() as HexColor;
}

export interface ColorStyleProps {
  className: string;
  style?: CSSProperties;
}

/** Block body / dot / accent color classes (preset class or custom `--c`). */
export function colorProps(color: PaletteColor | string | null | undefined): ColorStyleProps {
  if (typeof color === 'string') {
    if (isPresetColor(color)) return { className: `c-${color}` };
    if (isHexColor(color)) {
      return { className: 'c-custom', style: { '--c': color } as CSSProperties };
    }
  }
  return { className: 'c-indigo' };
}

/** Project top-bar color class (preset class or custom `--p`). */
export function projectColorProps(
  color: PaletteColor | string | null | undefined,
): ColorStyleProps {
  if (typeof color === 'string') {
    if (isPresetColor(color)) return { className: `p-${color}` };
    if (isHexColor(color)) return { className: '', style: { '--p': color } as CSSProperties };
  }
  return { className: '' };
}

/** Combines space (`--c`) and optional project (`--p`) color props for a block. */
export function blockColorProps(
  spaceColor: PaletteColor | string,
  projectColor?: PaletteColor | string | null,
): ColorStyleProps {
  const base = colorProps(spaceColor);
  const project = projectColorProps(projectColor);
  const className = [base.className, project.className].filter(Boolean).join(' ');
  if (!base.style && !project.style) return { className };
  return { className, style: { ...base.style, ...project.style } };
}

/** Normalizes user input (`#rgb`, `rgb`, `#rrggbb`, `rrggbb`) to uppercase #RRGGBB. */
export function normalizeHex(input: string): HexColor | null {
  const raw = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    const expanded = raw
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toUpperCase()}` as HexColor;
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toUpperCase()}` as HexColor;
  return null;
}

export interface Hsv {
  /** Hue in degrees, 0 ≤ h < 360. */
  h: number;
  /** Saturation, 0–1. */
  s: number;
  /** Value/brightness, 0–1. */
  v: number;
}

/** Converts a hex string to HSV; invalid input yields black. */
export function hexToHsv(hex: string): Hsv {
  const normalized = normalizeHex(hex);
  if (!normalized) return { h: 0, s: 0, v: 0 };
  const r = parseInt(normalized.slice(1, 3), 16) / 255;
  const g = parseInt(normalized.slice(3, 5), 16) / 255;
  const b = parseInt(normalized.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : delta / max;
  return { h, s, v: max };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Converts HSV (h degrees, s/v as 0–1) to uppercase #RRGGBB. */
export function hsvToHex(h: number, s: number, v: number): HexColor {
  const sat = clamp01(s);
  const val = clamp01(v);
  const hue = ((h % 360) + 360) % 360;

  const c = val * sat;
  const hp = hue / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const m = val - c;
  const toHex = (n: number): string =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}` as HexColor;
}
