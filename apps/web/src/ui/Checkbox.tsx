import { Icon } from '../icons/sprite.tsx';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Indeterminate renders the minus icon. */
  indeterminate?: boolean;
  disabled?: boolean;
  label: string;
}

/** `.checkbox > input + .checkbox__box`. */
export function Checkbox({ checked, onChange, indeterminate, disabled, label }: CheckboxProps) {
  return (
    <label className="checkbox">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        aria-checked={indeterminate ? 'mixed' : checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="checkbox__box">
        <Icon name={indeterminate ? 'minus' : 'check'} />
      </span>
    </label>
  );
}