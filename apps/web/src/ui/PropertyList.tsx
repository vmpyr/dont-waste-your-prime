import type { ReactNode } from 'react';

export interface PropertyItem {
  label: ReactNode;
  value?: ReactNode;
}

/** Drawer property list: 96px label column, left-aligned values. */
export function PropertyList({ items }: { items: PropertyItem[] }) {
  return (
    <div className="props">
      {items.map((item, i) => (
        <div key={i} className="prop">
          <span className="prop__label">{item.label}</span>
          <span className="prop__value">{item.value}</span>
        </div>
      ))}
    </div>
  );
}