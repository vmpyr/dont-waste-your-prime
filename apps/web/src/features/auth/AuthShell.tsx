// Shared auth page chrome: logo, centered card, footer.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { InstanceDTO } from '@prime/contracts';
import { LogoMark } from './LogoMark.tsx';

interface AuthShellProps {
  instance?: InstanceDTO;
  children: ReactNode;
}

export function AuthShell({ instance, children }: AuthShellProps) {
  const { t } = useTranslation('auth');
  return (
    <div className="au-page">
      <div className="au-logo">
        <LogoMark />
        {t('appName')}
      </div>
      {children}
      {instance && (
        <p className="au-foot">
          {`${instance.name} · v${instance.version} · `}
          <a href={instance.sourceUrl} target="_blank" rel="noreferrer">
            {t('foot.source')} ({t('foot.license')})
          </a>
        </p>
      )}
    </div>
  );
}
