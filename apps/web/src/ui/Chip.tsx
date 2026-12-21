import type { CSSProperties, ReactNode } from 'react';
import { Icon, type IconName } from '../icons/sprite.tsx';
import { colorProps, projectColorProps } from '../lib/color.ts';

interface ChipProps {
  children: ReactNode;
  className?: string;
}

export function Chip({ children, className = '' }: ChipProps) {
  return <span className={['chip', className].filter(Boolean).join(' ')}>{children}</span>;
}

/** Space chip: color dot (+2px project bar) + "Exam / Math". */
export function SpaceChip({
  color,
  projectColor,
  name,
  project,
  style,
}: {
  color: string;
  projectColor?: string | null;
  name: string;
  project?: string | null;
  style?: CSSProperties;
}) {
  const spaceColor = colorProps(color);
  const projColor = projectColorProps(projectColor);
  const mergedStyle =
    spaceColor.style || projColor.style || style
      ? ({ ...spaceColor.style, ...projColor.style, ...style } as CSSProperties)
      : undefined;
  const className = ['chip', 'chip--space', spaceColor.className, projColor.className]
    .filter(Boolean)
    .join(' ');
  return (
    <span className={className} style={mergedStyle}>
      <span className={project ? 'dot dot--project' : 'dot'} />
      {project ? `${name} / ${project}` : name}
    </span>
  );
}

/** Priority flag chip: `chip--p1` … `chip--p4`. */
export function PriorityFlag({ priority }: { priority: 1 | 2 | 3 | 4 }) {
  const classes = ['chip', 'chip--s', `chip--p${priority}`].filter(Boolean).join(' ');
  return (
    <span className={classes}>
      {priority < 3 && (
        <svg className="i">
          <use href="#i-flag" />
        </svg>
      )}
      P{priority}
    </span>
  );
}

/** Deadline badge: neutral | soon (≤24h) | overdue. */
export function DeadlineBadge({ label, tone }: { label: ReactNode; tone?: 'soon' | 'overdue' }) {
  const cls = ['chip', 'chip--s', 'chip--deadline', tone && `chip--deadline--${tone}`]
    .filter(Boolean)
    .join(' ');
  return (
    <span className={cls}>
      <Icon name="flag" />
      {label}
    </span>
  );
}

/** Suggestion reason chip; `warn` for near-break. */
export function ReasonChip({ icon = 'flag', warn = false, children }: { icon?: IconName; warn?: boolean; children: ReactNode }) {
  return (
    <span className={['chip', 'chip--reason', warn && 'chip--reason--warn'].filter(Boolean).join(' ')}>
      <Icon name={icon} />
      {children}
    </span>
  );
}

/** Badge: partial / stale / archived / count / hidden. */
export function Badge({
  variant,
  count,
  children,
}: {
  variant?: 'partial' | 'stale' | 'archived' | 'count' | 'danger' | 'default';
  count?: number;
  children?: ReactNode;
}) {
  const cls = ['badge', variant && variant !== 'default' && `badge--${variant}`].filter(Boolean).join(' ');
  return (
    <span className={cls}>
      {variant === 'stale' && <Icon name="refresh" />}
      {count != null ? count : children}
    </span>
  );
}