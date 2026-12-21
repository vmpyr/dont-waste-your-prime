import { useContext, type ReactNode } from 'react';
import { Icon, type IconName } from '../icons/sprite.tsx';
import { Kbd } from './Kbd.tsx';
import { PopoverCloseContext } from './Popover.tsx';

export interface MenuItem {
  id: string;
  icon?: IconName;
  label: ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export function Menu({ items, className = '' }: { items: MenuItem[]; className?: string }) {
  const closePopover = useContext(PopoverCloseContext);
  return (
    <div role="menu" className={['menu', className].filter(Boolean).join(' ')}>
      {items.map((item, i) => {
        const prevDanger = i > 0 ? items[i - 1]?.danger : false;
        return (
          <span key={item.id}>
            {i > 0 && prevDanger !== item.danger && <div className="menu__sep" />}
            <button
              role="menuitem"
              className={['menu__item', item.danger && 'menu__item--danger'].filter(Boolean).join(' ')}
              disabled={item.disabled}
              onClick={() => {
                item.onSelect();
                closePopover?.();
              }}
            >
              {item.icon && <Icon name={item.icon} />}
              <span className="menu__label">{item.label}</span>
              {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
            </button>
          </span>
        );
      })}
    </div>
  );
}