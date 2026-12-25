import type { RouteObject } from 'react-router';

import { MainLayout } from '~/layouts/main.layout';
import { ProjectLayout } from '~/layouts/project.layout';
import { SettingsLayout } from '~/layouts/settings.layout';
import { AboutPage } from '~/pages/about.page';
import { AccessTokensPage } from '~/pages/access-tokens.page';
import { AgentPage } from '~/pages/agent.page';
import { AgentsPage } from '~/pages/agents.page';
import { ErrorPage } from '~/pages/error.page';
import { GeneralSettingsPage } from '~/pages/general-settings.page';
import { HarnessesPage } from '~/pages/harnesses.page';
import { McpServerPage } from '~/pages/mcp-server.page';
import { McpServersPage } from '~/pages/mcp-servers.page';
import { NotFoundPage } from '~/pages/not-found.page';
import { ProjectUsagePage } from '~/pages/project-usage.page';
import { ProjectPage } from '~/pages/project.page';
import { SkillPage } from '~/pages/skill.page';
import { SkillsPage } from '~/pages/skills.page';
import { ThreadPage } from '~/pages/thread.page';
import {
  ABOUT_PATH,
  ACCESS_TOKENS_PATH,
  AGENTS_PATH,
  AGENT_PATH,
  HARNESSES_PATH,
  MCP_SERVERS_PATH,
  MCP_SERVER_PATH,
  PROJECT_PATH,
  PROJECT_USAGE_PATH,
  SETTINGS_PATH,
  SKILLS_PATH,
  SKILL_PATH,
  THREAD_PATH
} from '~/paths';

/**
 * The app's pages, each in the main layout. The layout is a route without a path, the parent of the pages, so it is mounted once and
 * draws each page in its `Outlet`. Its `element` is made here, once: React Router hands the same one back on every navigation, so the
 * layout is not even drawn again; only the `Outlet` is. A project and the settings each have a layout of their own within it, in the same way.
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
          { path: SKILLS_PATH, element: <SkillsPage /> },
          { path: SKILL_PATH, element: <SkillPage /> },
          { path: MCP_SERVERS_PATH, element: <McpServersPage /> },
          { path: MCP_SERVER_PATH, element: <McpServerPage /> },
          {
            element: <ProjectLayout />,
            children: [
              { path: PROJECT_PATH, element: <ProjectPage /> },
              { path: PROJECT_USAGE_PATH, element: <ProjectUsagePage /> }
            ]
          },
          {
            element: <SettingsLayout />,
            children: [
              { path: SETTINGS_PATH, element: <GeneralSettingsPage /> },
              { path: HARNESSES_PATH, element: <HarnessesPage /> },
              { path: ACCESS_TOKENS_PATH, element: <AccessTokensPage /> },
              { path: ABOUT_PATH, element: <AboutPage /> }
            ]
          },
          { path: '*', element: <NotFoundPage /> }
        ]
      }
    ]
  }
];
