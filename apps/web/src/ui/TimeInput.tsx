import { useEffect, useId, useState, type InputHTMLAttributes } from 'react';
import { FloatingPortal, autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { Icon } from '../icons/sprite.tsx';
import './time-input.css';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The 96 quarter-hour slots offered by the dropdown (00:00 … 23:45). */
const SLOTS: string[] = [];
for (let h = 0; h < 24; h++) {
  for (let m = 0; m < 60; m += 15) {
    SLOTS.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  }
}

/** Index of the slot nearest to (at-or-before) `t`; 0 when `t` is no HH:MM. */
function timeIndex(t: string): number {
  if (!TIME_RE.test(t)) return 0;
  const exact = SLOTS.indexOf(t);
  if (exact >= 0) return exact;
  for (let i = SLOTS.length - 1; i >= 0; i--) {
    const slot = SLOTS[i];
    if (slot !== undefined && slot <= t) return i;
  }
  return 0;
}

interface TimeInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  /** LocalTime "HH:MM" or empty string. */
  value: string;
  onChange: (value: string) => void;
}

/** Hybrid time field: typeable HH:MM input with a selectable quarter-hour dropdown. */
export function TimeInput({
  value,
  onChange,
  className = '',
  style,
  disabled,
  onBlur,
  onFocus,
  onKeyDown,
  ...rest
}: TimeInputProps) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = useId();
  const { refs, floatingStyles } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'bottom-start',
    middleware: [offset(4), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });

  const close = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const select = (slot: string) => {
    setText(slot);
    onChange(slot);
    close();
  };

  useEffect(() => {
    // Sync the draft when the controlled value changes externally.
    setText(value); // eslint-disable-line react-hooks/set-state-in-effect
  }, [value]);

  // Clicking outside the wrap or the dropdown closes it.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const wrap = refs.reference.current as Element | null;
      const menu = refs.floating.current as Element | null;
      if (!wrap?.contains(target) && !menu?.contains(target)) close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, refs.reference, refs.floating]);

  // Scroll the current/nearest time into the center of the list right after it
  // mounts (FloatingPortal mounts on a second render, so defer via rAF) —
  // e.g. 11:30 opens centered instead of at 00:00.
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const menuEl = document.getElementById(listId);
      const opt = menuEl?.querySelectorAll<HTMLElement>('.ti-opt')[timeIndex(text)];
      if (menuEl && opt) menuEl.scrollTop = opt.offsetTop - (menuEl.clientHeight - opt.offsetHeight) / 2;
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep the keyboard-highlighted option visible while navigating.
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const menuEl = document.getElementById(listId);
    const opt = menuEl?.querySelectorAll<HTMLElement>('.ti-opt')[activeIndex];
    if (menuEl && opt) menuEl.scrollTop = opt.offsetTop - (menuEl.clientHeight - opt.offsetHeight) / 2;
  }, [open, activeIndex, listId]);

  return (
    <>
      <span className="ti-wrap" ref={refs.setReference} style={style}>
        <input
          className={[className || 'input', 'input--time', 'ti-input'].filter(Boolean).join(' ')}
          type="text"
          inputMode="numeric"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          placeholder="--:--"
          value={text}
          disabled={disabled}
          onChange={(e) => {
            const next = e.target.value;
            setText(next);
            // Commit immediately when the field holds a complete HH:MM so the
            // surrounding validation/preview always reflect what is typed.
            if (TIME_RE.test(next)) onChange(next);
          }}
          onFocus={(e) => {
            if (!disabled) {
              setActiveIndex(-1);
              setOpen(true);
            }
            onFocus?.(e);
          }}
          onBlur={(e) => {
            close();
            if (TIME_RE.test(text)) onChange(text);
            else setText(value);
            onBlur?.(e);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              if (!open) setOpen(true);
              setActiveIndex((i) => {
                if (i < 0) return timeIndex(text);
                const dir = e.key === 'ArrowDown' ? 1 : -1;
                return (i + dir + SLOTS.length) % SLOTS.length;
              });
            } else if (e.key === 'Enter') {
              if (open) {
                e.preventDefault();
                const active = activeIndex >= 0 ? SLOTS[activeIndex] : undefined;
                if (active !== undefined) select(active);
                else if (TIME_RE.test(text)) onChange(text);
                close();
              } else if (TIME_RE.test(text)) {
                onChange(text);
              }
            } else if (e.key === 'Escape') {
              close();
            }
            onKeyDown?.(e);
          }}
          {...rest}
        />
        <button
          type="button"
          tabIndex={-1}
          className="ti-toggle"
          aria-label={rest['aria-label'] ? `${rest['aria-label']} options` : 'Time options'}
          disabled={disabled}
          onMouseDown={(e) => {
            e.preventDefault();
            setOpen((o) => !o);
            setActiveIndex(-1);
          }}
        >
          <Icon name="chevron-down" />
        </button>
      </span>
      {open && (
        <FloatingPortal>
          <div
            // eslint-disable-next-line react-hooks/refs
            ref={refs.setFloating}
            style={floatingStyles}
            id={listId}
            role="listbox"
            className="ti-menu"
          >
            {SLOTS.map((slot, i) => {
              const isSelected = slot === text || slot === value;
              const isActive = i === activeIndex;
              return (
                <button
                  key={slot}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={['ti-opt', isActive && 'is-active', isSelected && 'is-selected'].filter(Boolean).join(' ')}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    select(slot);
                  }}
                >
                  {slot}
                  {isSelected && <Icon name="check" />}
                </button>
              );
            })}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
