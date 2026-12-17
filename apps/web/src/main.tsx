import './i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { Providers } from './app/providers.tsx';
import { router } from './app/router.tsx';
import { applyStoredTheme } from './app/theme.ts';
import { registerServiceWorker } from './sw/register.ts';
import './fonts/fonts.css';
import './styles/tokens.css';
import './styles/components.css';
import './styles/app.css';
import './icons/icons.css';

// Apply the persisted theme before first paint (CSP forbids inline scripts).
applyStoredTheme();

// Production only: register the service worker (offline shell, push).
registerServiceWorker();

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('missing #root element');

createRoot(rootEl).render(
  <StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
);
