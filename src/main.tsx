import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import './styles/tokens.css';
import './styles/fonts.css';
import './styles/base.css';
import { appRoutes } from './app/router';
import { ApiProvider } from './api/ApiProvider';

const container = document.getElementById('root');
if (!container) throw new Error('Missing app root');

const router = createBrowserRouter(appRoutes);
createRoot(container).render(
  <StrictMode>
    <ApiProvider>
      <RouterProvider router={router} />
    </ApiProvider>
  </StrictMode>,
);
