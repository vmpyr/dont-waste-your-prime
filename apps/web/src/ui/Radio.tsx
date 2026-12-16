interface RadioProps {
  checked: boolean;
  onChange: () => void;
  name?: string;
  disabled?: boolean;
  label: string;
}

/** `.radio > input + .radio__box`. */
export function Radio({ checked, onChange, name, disabled, label }: RadioProps) {
  return (
    <label className="radio">
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={onChange}
      />
      <span className="radio__box" />
    </label>
  );
}