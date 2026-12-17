import type { RouteObject } from 'react-router';

import { App } from '~/app';
import { AgentPage } from '~/components/agent-page';
import { AgentsPage } from '~/components/agents-page';
import { EnvironmentPage } from '~/components/environment-page';
import { EnvironmentsPage } from '~/components/environments-page';
import { ErrorPage } from '~/components/error-page';
import { PageNotFound } from '~/components/page-not-found';
import { ThreadWindow } from '~/components/thread-window';
import { AGENTS_PATH, AGENT_PATH } from '~/lib/agent-route';
import { ENVIRONMENTS_PATH, ENVIRONMENT_PATH } from '~/lib/environment-route';
import { THREAD_PATH } from '~/lib/thread-route';

/** The app's pages, each beside the sidebar. */
export const routes: RouteObject[] = [
  {
    element: <App />,
    errorElement: <ErrorPage hasSidebar={false} />,
    children: [
      {
        errorElement: <ErrorPage hasSidebar />,
        children: [
          { index: true, element: <ThreadWindow /> },
          { path: THREAD_PATH, element: <ThreadWindow /> },
          { path: AGENTS_PATH, element: <AgentsPage /> },
          { path: AGENT_PATH, element: <AgentPage /> },
          { path: ENVIRONMENTS_PATH, element: <EnvironmentsPage /> },
          { path: ENVIRONMENT_PATH, element: <EnvironmentPage /> },
          { path: '*', element: <PageNotFound /> }
        ]
      }
    ]
  }
];
