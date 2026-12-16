import type { ReactNode } from 'react';

export interface TabDef {
  id: string;
  label: ReactNode;
  count?: number;
  danger?: boolean;
}

/** Tab strip: `.tabs > .tab[.is-active]` with optional count badge. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: TabDef[];
  value: T;
  onChange: (id: string) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={tab.id === value}
          className={['tab', tab.id === value && 'is-active'].filter(Boolean).join(' ')}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.count != null && (
            <span className={['badge', 'badge--count', tab.danger && 'badge--danger', 'tab__badge'].filter(Boolean).join(' ')}>
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}