import type { ReactNode } from 'react';

interface FieldProps {
  label?: ReactNode;
  htmlFor?: string;
  help?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
}

/** Wrapper emitting `.field__label`, `.field__help`, `.field__error`. */
export function Field({ label, htmlFor, help, error, children }: FieldProps) {
  return (
    <div className="field">
      {label && (
        <label className="field__label" htmlFor={htmlFor}>
          {label}
        </label>
      )}
      {children}
      {error && (
        <span className="field__error">
          <svg className="i">
            <use href="#i-alert-circle" />
          </svg>
          {error}
        </span>
      )}
      {help && <span className="field__help">{help}</span>}
    </div>
  );
}