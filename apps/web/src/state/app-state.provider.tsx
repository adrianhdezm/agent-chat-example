import type { ReactNode } from 'react';

import { AgentListProvider } from '~/state/agent-list/agent-list.provider';
import { OpenThreadProvider } from '~/state/open-thread/open-thread.provider';
import { ProjectListProvider } from '~/state/project-list/project-list.provider';
import { ServerConnectionProvider } from '~/state/server-connection/server-connection.provider';
import { SkillListProvider } from '~/state/skill-list/skill-list.provider';
import { ThreadListProvider } from '~/state/thread-list/thread-list.provider';

/**
 * All the app's state, a slice in a provider of its own, as a store would hold it. The server's connection comes first: every slice
 * listens to it for the events that matter to it. The open thread comes last, as it reads the agents to know which one is picked.
 * Each takes what is inside as `children`, so a change to one draws again only what reads it.
 */
export function AppStateProvider({ children }: { readonly children: ReactNode }) {
  return (
    <ServerConnectionProvider>
      <ProjectListProvider>
        <ThreadListProvider>
          <AgentListProvider>
            <SkillListProvider>
              <OpenThreadProvider>{children}</OpenThreadProvider>
            </SkillListProvider>
          </AgentListProvider>
        </ThreadListProvider>
      </ProjectListProvider>
    </ServerConnectionProvider>
  );
}
