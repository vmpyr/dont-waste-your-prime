import { useEffect, useState, type InputHTMLAttributes } from 'react';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

interface TimeInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  /** LocalTime "HH:MM" or empty string. */
  value: string;
  onChange: (value: string) => void;
}

/** Time field emitting `.input--time`, validated as HH:MM. */
export function TimeInput({ value, onChange, className = '', ...rest }: TimeInputProps) {
  const [text, setText] = useState(value);

  useEffect(() => {
    // Sync the draft when the controlled value changes externally.
    setText(value); // eslint-disable-line react-hooks/set-state-in-effect
  }, [value]);

  return (
    <input
      className={[className || 'input', 'input--time'].filter(Boolean).join(' ')}
      type="text"
      inputMode="numeric"
      placeholder="--:--"
      value={text}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        // Commit immediately when the field holds a complete HH:MM so the
        // surrounding validation/preview always reflect what is typed.
        if (TIME_RE.test(next)) onChange(next);
      }}
      onBlur={() => {
        if (TIME_RE.test(text)) onChange(text);
        else setText(value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && TIME_RE.test(text)) onChange(text);
      }}
      {...rest}
    />
  );
}