import { type RouteObject, createHashRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';

let stopRouter: (() => void) | undefined;

/** Leaves the next test a URL that names no page. Unmounted first, or the screen would follow the URL there. */
afterEach(async () => {
  await cleanup();
  stopRouter?.();
  stopRouter = undefined;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
});

/** Renders the routes as `main.tsx` does, on the page the URL names. */
export async function renderRoutes(routes: RouteObject[]): Promise<void> {
  const router = createHashRouter(routes);
  stopRouter = () => {
    router.dispose();
  };
  await render(<RouterProvider router={router} />);
}
