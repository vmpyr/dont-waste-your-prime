import type { ReactNode } from 'react';
import { Icon, type IconName } from '../icons/sprite.tsx';

export interface EmptyStateProps {
  icon: IconName;
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
}

/** Empty/loading placeholder: 40px icon, title, hint, primary action. */
export function EmptyState({ icon, title, hint, action }: EmptyStateProps) {
  return (
    <div className="empty">
      <span className="empty__icon">
        <Icon name={icon} />
      </span>
      <p className="empty__title">{title}</p>
      {hint && <p className="empty__hint">{hint}</p>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  );
}