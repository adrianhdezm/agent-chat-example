import type { RouteObject } from 'react-router';

import { MainLayout } from '~/layouts/main/main.layout';
import { AgentPage } from '~/pages/agent/agent.page';
import { AgentsPage } from '~/pages/agents/agents.page';
import { EnvironmentPage } from '~/pages/environment/environment.page';
import { EnvironmentsPage } from '~/pages/environments/environments.page';
import { ErrorPage } from '~/pages/error/error.page';
import { NotFoundPage } from '~/pages/not-found/not-found.page';
import { ThreadPage } from '~/pages/thread/thread.page';
import { AGENTS_PATH, AGENT_PATH, ENVIRONMENTS_PATH, ENVIRONMENT_PATH, THREAD_PATH } from '~/router/paths';

/**
 * The app's pages, each in the main layout. The layout is a route without a path, the parent of the pages, so it is mounted once and
 * draws each page in its `Outlet`. Its `element` is made here, once: React Router hands the same one back on every navigation, so the
 * layout is not even drawn again; only the `Outlet` is.
 */
export const routes: RouteObject[] = [
  {
    element: <MainLayout />,
    // The layout itself failed: there is no sidebar to show the error beside.
    errorElement: <ErrorPage hasSidebar={false} />,
    children: [
      {
        // A page failed: the layout stays, and the error is shown where the page would be.
        errorElement: <ErrorPage hasSidebar />,
        children: [
          { index: true, element: <ThreadPage /> },
          { path: THREAD_PATH, element: <ThreadPage /> },
          { path: AGENTS_PATH, element: <AgentsPage /> },
          { path: AGENT_PATH, element: <AgentPage /> },
          { path: ENVIRONMENTS_PATH, element: <EnvironmentsPage /> },
          { path: ENVIRONMENT_PATH, element: <EnvironmentPage /> },
          { path: '*', element: <NotFoundPage /> }
        ]
      }
    ]
  }
];
