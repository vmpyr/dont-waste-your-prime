import { useEffect } from 'react';
import './toast.css';
import { useTranslation } from 'react-i18next';
import { Icon, type IconName } from '../icons/sprite.tsx';
import { dismissAfter, useToasts, type ToastVariant } from '../state/toasts.ts';

const ICONS: Record<ToastVariant, IconName> = {
  default: 'check-circle',
  success: 'check-circle',
  warning: 'moon',
  danger: 'alert-circle',
};

/** Renders the toast stack; auto-dismisses per toast duration. */
export function ToastHost() {
  const { t } = useTranslation();
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);

  useEffect(() => {
    const timers = toasts.map((toast) => {
      if (toast.duration === 0) return undefined;
      return setTimeout(() => dismiss(toast.id), toast.duration);
    });
    return () => timers.forEach((id) => id && clearTimeout(id));
  }, [toasts, dismiss]);

  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={['toast', toast.variant !== 'default' && `toast--${toast.variant}`].filter(Boolean).join(' ')}>
          <span className="toast__icon">
            <Icon name={ICONS[toast.variant]} />
          </span>
          <span className="toast__msg">{t(toast.message, { defaultValue: toast.message })}</span>
          <span className="toast__actions">
            {toast.actions?.map((action) => (
              <button key={action.label} className="toast__btn" onClick={action.onClick}>
                {action.label}
              </button>
            ))}
            <button
              className="toast__btn toast__close"
              aria-label="Dismiss"
              onClick={() => dismiss(toast.id)}
            >
              <Icon name="x" />
            </button>
          </span>
        </div>
      ))}
    </div>
  );
}

export { dismissAfter };