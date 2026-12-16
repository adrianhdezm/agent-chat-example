import { Navigate, type RouteObject } from 'react-router';

import { App } from '~/app';
import { ThreadWindow } from '~/components/thread-window';
import { THREAD_PATH } from '~/lib/thread-route';

/** The app's pages, each beside the sidebar. One the app does not have leads to the welcome. */
export const routes: RouteObject[] = [
  {
    element: <App />,
    children: [
      { index: true, element: <ThreadWindow /> },
      { path: THREAD_PATH, element: <ThreadWindow /> },
      { path: '*', element: <Navigate to="/" replace /> }
    ]
  }
];
