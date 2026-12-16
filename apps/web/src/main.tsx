import './i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { IconSprite } from './icons/sprite';
import { router } from './app/router';
import './styles/tokens.css';
import './styles/components.css';
import './styles/app.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('missing #root element');

createRoot(rootEl).render(
  <StrictMode>
    <IconSprite />
    <RouterProvider router={router} />
  </StrictMode>,
);
