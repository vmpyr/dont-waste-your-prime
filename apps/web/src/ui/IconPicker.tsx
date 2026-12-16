import { Icon, type IconName } from '../icons/sprite.tsx';

const SPACE_ICONS: IconName[] = [
  'target', 'book', 'dumbbell', 'cake', 'flag', 'heart', 'briefcase', 'home', 'music', 'code', 'globe', 'star',
];

interface IconPickerProps {
  value: string;
  onChange: (icon: string) => void;
}

/** Grid of the space icon set. */
export function IconPicker({ value, onChange }: IconPickerProps) {
  return (
    <div className="icon-grid">
      {SPACE_ICONS.map((icon) => (
        <button
          key={icon}
          type="button"
          className={['icn', icon === value && 'is-active'].filter(Boolean).join(' ')}
          aria-label={icon}
          aria-pressed={icon === value}
          onClick={() => onChange(icon)}
        >
          <Icon name={icon} />
        </button>
      ))}
    </div>
  );
}