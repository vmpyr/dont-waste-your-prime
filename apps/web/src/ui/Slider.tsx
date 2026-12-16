import { useRef } from 'react';

interface SliderProps {
  /** 0..1 fraction. */
  value: number;
  onChange: (value: number) => void;
  label: string;
}

/** Slider for thresholds (e.g. reflection ±10–50%). */
export function Slider({ value, onChange, label }: SliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);

  function update(clientX: number): void {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onChange(ratio);
  }

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Math.round(value * 100)}
      className="slider"
      onPointerDown={(e) => update(e.clientX)}
      onPointerMove={(e) => e.buttons > 0 && update(e.clientX)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 0.05 : 0.1;
        if (e.key === 'ArrowRight') onChange(Math.min(1, value + step));
        if (e.key === 'ArrowLeft') onChange(Math.max(0, value - step));
      }}
    >
      <div className="slider__fill" style={{ width: `${value * 100}%` }} />
      <span className="slider__thumb" style={{ left: `${value * 100}%` }} />
    </div>
  );
}