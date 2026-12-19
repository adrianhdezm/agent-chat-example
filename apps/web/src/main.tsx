import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import '~/app.css';
import { routes } from '~/router/routes';

const root = document.getElementById('root');
if (!root) {
  throw new Error('index.html has no #root');
}
// In the hash, so that the server has only the one page to serve.
const router = createHashRouter(routes);
createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
