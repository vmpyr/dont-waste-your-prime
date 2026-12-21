import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { PALETTE_COLORS, type HexColor, type PaletteColor } from '@prime/contracts';
import {
  hexToHsv,
  hsvToHex,
  isHexColor,
  normalizeHex,
  resolveHex,
  type Hsv,
} from '../lib/color.ts';
import { Popover } from './Popover.tsx';
import './colorPicker.css';

export interface ColorPickerProps {
  value: PaletteColor;
  onChange: (color: PaletteColor) => void;
  label?: string;
  /** 'swatches' renders the 12 preset swatches + custom button inline (default).
   *  'compact' renders a single swatch button that opens a popover with presets + custom picker. */
  variant?: 'swatches' | 'compact';
  className?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function ColorPanel({
  value,
  onChange,
}: {
  value: PaletteColor;
  onChange: (color: PaletteColor) => void;
}) {
  const { t } = useTranslation();
  const initialHex = resolveHex(value);
  const initialHsv = hexToHsv(initialHex);
  const [hsv, setHsv] = useState<Hsv>(initialHsv);
  const [hexText, setHexText] = useState<string>(initialHex);
  const hsvRef = useRef<Hsv>(initialHsv);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nextHex = resolveHex(value);
    const next = hexToHsv(nextHex);
    const prev = hsvRef.current;
    // Preserve hue on greys/black so dragging to white/black doesn't snap the slider.
    const merged: Hsv = {
      h: next.s <= 0.0001 || next.v <= 0.0001 ? prev.h : next.h,
      s: next.s,
      v: next.v,
    };
    hsvRef.current = merged;
    setHsv(merged);
    setHexText(nextHex);
  }, [value]);

  const currentHex = hsvToHex(hsv.h, hsv.s, hsv.v);

  const commitHsv = (next: Hsv) => {
    hsvRef.current = next;
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v);
    setHexText(hex);
    onChange(hex);
  };

  const commitHex = (hex: HexColor, syncText: boolean) => {
    const next = hexToHsv(hex);
    const prev = hsvRef.current;
    const merged: Hsv = {
      h: next.s <= 0.0001 || next.v <= 0.0001 ? prev.h : next.h,
      s: next.s,
      v: next.v,
    };
    hsvRef.current = merged;
    setHsv(merged);
    if (syncText) setHexText(hex);
    onChange(hex);
  };

  const updateSv = (clientX: number, clientY: number) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = clamp((clientX - rect.left) / rect.width, 0, 1);
    const v = 1 - clamp((clientY - rect.top) / rect.height, 0, 1);
    commitHsv({ h: hsvRef.current.h, s, v });
  };

  const onSvPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateSv(e.clientX, e.clientY);
  };

  const onSvPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      updateSv(e.clientX, e.clientY);
    }
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const onSvKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.1 : 0.01;
    const { h, s, v } = hsvRef.current;
    let nextS = s;
    let nextV = v;
    switch (e.key) {
      case 'ArrowLeft':
        nextS = clamp(s - step, 0, 1);
        break;
      case 'ArrowRight':
        nextS = clamp(s + step, 0, 1);
        break;
      case 'ArrowUp':
        nextV = clamp(v + step, 0, 1);
        break;
      case 'ArrowDown':
        nextV = clamp(v - step, 0, 1);
        break;
      default:
        return;
    }
    e.preventDefault();
    commitHsv({ h, s: nextS, v: nextV });
  };

  const updateHue = (clientX: number) => {
    const el = hueRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const fraction = clamp((clientX - rect.left) / rect.width, 0, 1);
    const h = Math.min(359.999, fraction * 360);
    commitHsv({ ...hsvRef.current, h });
  };

  const onHuePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateHue(e.clientX);
  };

  const onHuePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      updateHue(e.clientX);
    }
  };

  const onHueKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 1;
    let delta: number;
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        delta = -step;
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        delta = step;
        break;
      default:
        return;
    }
    e.preventDefault();
    const h = (((hsvRef.current.h + delta) % 360) + 360) % 360;
    commitHsv({ ...hsvRef.current, h });
  };

  const onHexChange = (raw: string) => {
    setHexText(raw);
    const body = raw.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(body)) {
      commitHex(`#${body.toUpperCase()}` as HexColor, false);
    }
  };

  const commitTypedHex = () => {
    const normalized = normalizeHex(hexText);
    if (!normalized) {
      setHexText(currentHex);
      return;
    }
    const next = hexToHsv(normalized);
    const prev = hsvRef.current;
    const merged: Hsv = {
      h: next.s <= 0.0001 || next.v <= 0.0001 ? prev.h : next.h,
      s: next.s,
      v: next.v,
    };
    hsvRef.current = merged;
    setHsv(merged);
    setHexText(normalized);
    if (normalized !== resolveHex(value)) onChange(normalized);
  };

  return (
    <div className="cpk-picker">
      <div
        ref={svRef}
        className="cpk-sv"
        style={{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }}
        role="slider"
        tabIndex={0}
        aria-label={t('colorPicker.saturationBrightness')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={`${Math.round(hsv.s * 100)}% / ${Math.round(hsv.v * 100)}%`}
        onPointerDown={onSvPointerDown}
        onPointerMove={onSvPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onSvKeyDown}
      >
        <span
          className="cpk-sv__thumb"
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            backgroundColor: currentHex,
          }}
        />
      </div>
      <div
        ref={hueRef}
        className="cpk-hue"
        role="slider"
        tabIndex={0}
        aria-label={t('colorPicker.hue')}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        onPointerDown={onHuePointerDown}
        onPointerMove={onHuePointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onHueKeyDown}
      >
        <span
          className="cpk-hue__thumb"
          style={{
            left: `${(hsv.h / 360) * 100}%`,
            backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
          }}
        />
      </div>
      <div className="cpk-hex-row">
        <span className="cpk-preview" style={{ backgroundColor: currentHex }} aria-hidden="true" />
        <input
          className="cpk-hex-input"
          value={hexText}
          aria-label={t('colorPicker.hex')}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => onHexChange(e.target.value)}
          onBlur={commitTypedHex}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitTypedHex();
            }
          }}
        />
      </div>
    </div>
  );
}

/** VSCode-style color picker: 12 preset swatches + custom hex picker popover. */
export function ColorPicker({
  value,
  onChange,
  label,
  variant = 'swatches',
  className,
}: ColorPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const isCustom = isHexColor(value);
  const hex = resolveHex(value);
  const customStyle = isCustom ? ({ '--c': hex } as CSSProperties) : undefined;

  if (variant === 'compact') {
    return (
      <div className={['cpk', 'cpk--compact', className].filter(Boolean).join(' ')}>
        <Popover
          open={open}
          onOpenChange={setOpen}
          placement="bottom-start"
          className="cpk-popover"
          trigger={
            <button
              type="button"
              className={['cpk-trigger', isCustom ? 'c-custom' : `c-${value}`]
                .filter(Boolean)
                .join(' ')}
              style={customStyle}
              aria-label={label ?? t('colorPicker.chooseColor')}
              aria-haspopup="dialog"
              aria-expanded={open}
            >
              <span className="cpk-trigger__dot" aria-hidden="true" />
            </button>
          }
          content={
            <div className="cpk-panel">
              <div
                className="cpk-swatches cpk-swatches--compact"
                role="group"
                aria-label={t('colorPicker.presets')}
              >
                {PALETTE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    aria-pressed={value === c}
                    className={['swatch', `c-${c}`, value === c && 'swatch--selected']
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => {
                      onChange(c);
                      setOpen(false);
                    }}
                  />
                ))}
              </div>
              <ColorPanel value={value} onChange={onChange} />
            </div>
          }
        />
      </div>
    );
  }

  return (
    <div
      className={['cpk', className].filter(Boolean).join(' ')}
      role="group"
      aria-label={label ?? t('colorPicker.chooseColor')}
    >
      <div className="cpk-swatches">
        {PALETTE_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            aria-pressed={value === c}
            className={['swatch', `c-${c}`, value === c && 'swatch--selected']
              .filter(Boolean)
              .join(' ')}
            onClick={() => onChange(c)}
          />
        ))}
        <Popover
          open={open}
          onOpenChange={setOpen}
          placement="bottom-start"
          className="cpk-popover"
          trigger={
            <button
              type="button"
              aria-label={t('colorPicker.custom')}
              aria-pressed={isCustom}
              title={t('colorPicker.custom')}
              className={[
                'swatch',
                'cpk-custom-btn',
                isCustom && 'cpk-custom-btn--active',
                isCustom && 'swatch--selected',
              ]
                .filter(Boolean)
                .join(' ')}
              style={customStyle}
            />
          }
          content={
            <div className="cpk-panel">
              <ColorPanel value={value} onChange={onChange} />
            </div>
          }
        />
      </div>
    </div>
  );
}
