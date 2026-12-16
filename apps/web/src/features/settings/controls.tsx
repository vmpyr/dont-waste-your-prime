// Shared settings row/save-status controls.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/index.ts';

export function Row({
  label,
  desc,
  children,
  stack = false,
}: {
  label: ReactNode;
  desc?: ReactNode;
  children: ReactNode;
  stack?: boolean;
}) {
  return (
    <div className={['st-row', stack && 'st-row--stack'].filter(Boolean).join(' ')}>
      <div className="st-row__text">
        <div className="st-row__label">{label}</div>
        {desc && <div className="st-row__desc">{desc}</div>}
      </div>
      <div className="st-row__ctl">{children}</div>
    </div>
  );
}

export function Section({
  title,
  status,
}: {
  title: ReactNode;
  status?: ReactNode;
}) {
  return (
    <section className="st-section">
      <span className="st-section__title">{title}</span>
      <span className="st-section__spacer" />
      {status}
    </section>
  );
}

export function SaveStatus({ saving, online }: { saving: boolean; online: boolean }) {
  const { t } = useTranslation('settings');
  if (!online) {
    return (
      <span className="st-save st-save--pending">
        <Icon name="wifi-off" />
        {t('needsConnection')}
      </span>
    );
  }
  return (
    <span className={['st-save', saving && 'st-save--pending'].filter(Boolean).join(' ')}>
      <Icon name="check" />
      {saving ? t('saving') : t('saved')}
    </span>
  );
}
