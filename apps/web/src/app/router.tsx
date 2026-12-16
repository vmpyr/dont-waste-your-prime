import { createRootRoute, createRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

const rootRoute = createRootRoute({
  component: Root,
});

function Root() {
  const { t } = useTranslation();
  return <div>{t('app.name')}</div>;
}

export const router = createRouter({ routeTree: rootRoute });
