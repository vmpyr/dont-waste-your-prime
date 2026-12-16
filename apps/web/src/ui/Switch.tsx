import { Icon } from '../icons/sprite.tsx';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
}

/** `.switch > .switch__track > .switch__thumb`. */
export function Switch({ checked, onChange, disabled, label }: SwitchProps) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
      <span className="switch__track">
        <span className="switch__thumb" />
      </span>
    </label>
  );
}

export function CheckboxIcon() {
  return <Icon name="check" className="i i--check" />;
}