import type { SelectHTMLAttributes } from 'react';

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={className || 'select'} {...rest}>
      {children}
    </select>
  );
}