import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from '../icons/sprite.tsx';
import { Button, type ButtonSize, type ButtonVariant } from './Button.tsx';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  variant?: ButtonVariant;
  size?: ButtonSize;
  label: string;
}

/** Square icon-only button — always needs an aria-label. */
export function IconButton({ icon, label, variant = 'ghost', size = 'md', ...rest }: IconButtonProps) {
  return (
    <Button variant={variant} size={size} icon aria-label={label} {...rest}>
      <Icon name={icon} />
    </Button>
  );
}

export { Icon, type IconName };