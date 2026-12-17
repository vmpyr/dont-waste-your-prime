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

/** Renders the toast stack; auto-dismiss timers live in `state/toasts.ts`. */
export function ToastHost() {
  const { t } = useTranslation();
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);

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
              <button
                key={action.label}
                type="button"
                className="toast__btn"
                onClick={() => {
                  action.onClick();
                  dismiss(toast.id);
                }}
              >
                {action.label}
              </button>
            ))}
            <button
              type="button"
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