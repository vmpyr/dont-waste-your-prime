import type { Ref, TextareaHTMLAttributes } from 'react';

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ error, className = '', ref, ...rest }: TextareaProps) {
  const classes = ['textarea', error && 'textarea--error', className].filter(Boolean).join(' ');
  return <textarea className={classes} ref={ref} {...rest} />;
}