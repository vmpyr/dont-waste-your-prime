// Footer links pinned at the very bottom of the sidebar (outside the scroll).
import { useTranslation } from 'react-i18next';
import { useNavigate } from '@tanstack/react-router';
import { useInstance } from '../../hooks/useQueries.ts';

export function SideFooter() {
  const { t } = useTranslation('sidebar');
  const navigate = useNavigate();
  const { data: instance } = useInstance();
  return (
    <div className="side-footer">
      <a
        href="/reports"
        onClick={(e) => {
          e.preventDefault();
          void navigate({ to: '/reports' });
        }}
      >
        {t('footer.reports')}
      </a>
      <a
        href="/settings/profile"
        onClick={(e) => {
          e.preventDefault();
          void navigate({ to: '/settings/profile' });
        }}
      >
        {t('footer.settings')}
      </a>
      <span style={{ flex: 1 }} />
      {instance?.sourceUrl && (
        <a href={instance.sourceUrl} target="_blank" rel="noreferrer">
          {t('footer.source')}
        </a>
      )}
    </div>
  );
}
