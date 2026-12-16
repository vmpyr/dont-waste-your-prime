import type { ReactNode } from 'react';
import { Icon, type IconName } from '../icons/sprite.tsx';

export type BannerVariant = 'error' | 'warning' | 'info' | 'success';

const ICONS: Record<BannerVariant, IconName> = {
  error: 'alert-circle',
  warning: 'alert-triangle',
  info: 'info',
  success: 'check-circle',
};

export interface BannerProps {
  variant?: BannerVariant;
  children: ReactNode;
  action?: ReactNode;
}

/** Inline region banner with optional retry/action. */
export function Banner({ variant = 'error', children, action }: BannerProps) {
  return (
    <div className={`banner banner--${variant}`}>
      <Icon name={ICONS[variant]} />
      <div className="banner__body">
        {children}
        {action && <div className="banner__actions">{action}</div>}
      </div>
    </div>
  );
}