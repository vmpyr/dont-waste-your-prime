import type { ReactNode } from 'react';

interface ChipSelectProps<T extends string> {
  options: Array<{ value: T; label: ReactNode }>;
  value: T | T[] | null;
  onChange: (value: T | null) => void;
  multi?: boolean;
}

/** Toggleable chip select (single or multi). */
export function ChipSelect<T extends string>({ options, value, onChange, multi = false }: ChipSelectProps<T>) {
  return (
    <div className="chiprow">
      {options.map((opt) => {
        const selected = multi ? (value as unknown as T[])?.includes(opt.value) : value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            className={['chip', 'chip--select', selected && 'is-active'].filter(Boolean).join(' ')}
            aria-pressed={!!selected}
            onClick={() => {
              if (multi) {
                const arr = ((value as unknown as T[]) ?? []) as T[];
                const next = arr.includes(opt.value) ? arr.filter((v) => v !== opt.value) : [...arr, opt.value];
                onChange(next.length ? (next as unknown as T) : null);
              } else {
                onChange(selected ? null : opt.value);
              }
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}