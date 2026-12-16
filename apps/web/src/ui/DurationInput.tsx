import { useEffect, useState, type InputHTMLAttributes } from 'react';
import { formatDuration, parseDuration } from '@prime/core/format';

interface DurationInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  /** Minutes. */
  value: number;
  onChange: (minutes: number) => void;
}

/** Duration field (minutes) accepting "90", "1.5h", "1h 30m", "45m". */
export function DurationInput({ value, onChange, className = '', ...rest }: DurationInputProps) {
  const [text, setText] = useState(() => formatDuration(value));

  useEffect(() => {
    // Sync the draft when the controlled value changes externally.
    setText(formatDuration(value)); // eslint-disable-line react-hooks/set-state-in-effect
  }, [value]);

  function commit() {
    const minutes = parseDuration(text);
    if (minutes != null) {
      onChange(minutes);
      setText(formatDuration(minutes));
    } else {
      setText(formatDuration(value));
    }
  }

  return (
    <input
      className={className || 'input'}
      type="text"
      inputMode="numeric"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      {...rest}
    />
  );
}