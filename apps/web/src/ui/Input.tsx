import type { InputHTMLAttributes } from 'react';

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  error?: boolean;
  time?: boolean;
  large?: boolean;
}

export function Input({ error, time, large = false, className = '', ...rest }: InputProps) {
  const classes = ['input', error && 'input--error', time && 'input--time', large && 'input--lg', className]
    .filter(Boolean)
    .join(' ');
  return <input className={classes} {...rest} />;
}