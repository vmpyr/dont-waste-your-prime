import type { KeyboardEvent, ReactNode } from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface SegmentedProps<T extends string> {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}

/** Single-select segmented control: `.segmented > .segmented__item.is-active`. */
export function Segmented<T extends string>({ value, options, onChange, className = '' }: SegmentedProps<T>) {
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (dir === 0) return;
    e.preventDefault();
    const next = options[(index + dir + options.length) % options.length];
    if (next) onChange(next.value);
  };

  return (
    <div className={className || 'segmented'} role="tablist" aria-label="segmented">
      {options.map((opt, i) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={opt.value === value}
          className={['segmented__item', opt.value === value && 'is-active'].filter(Boolean).join(' ')}
          onClick={() => onChange(opt.value)}
          onKeyDown={(e) => onKeyDown(e, i)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}