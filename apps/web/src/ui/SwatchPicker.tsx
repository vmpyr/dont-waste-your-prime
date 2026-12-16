import { PALETTE_COLORS, type PaletteColor } from '@prime/contracts';

interface SwatchPickerProps {
  value: PaletteColor;
  onChange: (color: PaletteColor) => void;
}

/** 12-color space swatch picker. Emits `.sw.c-{color}` buttons. */
export function SwatchPicker({ value, onChange }: SwatchPickerProps) {
  return (
    <div className="sw-grid">
      {PALETTE_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className={['sw', `c-${color}`, color === value && 'is-active'].filter(Boolean).join(' ')}
          aria-label={color}
          aria-pressed={color === value}
          onClick={() => onChange(color)}
        />
      ))}
    </div>
  );
}