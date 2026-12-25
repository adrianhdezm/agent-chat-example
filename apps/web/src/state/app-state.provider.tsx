import type { ReactNode } from 'react';

import { AccessTokenListProvider } from '~/state/access-token-list/access-token-list.provider';
import { AgentListProvider } from '~/state/agent-list/agent-list.provider';
import { LineCommentsProvider } from '~/state/line-comments/line-comments.provider';
import { McpServerListProvider } from '~/state/mcp-server-list/mcp-server-list.provider';
import { OpenThreadProvider } from '~/state/open-thread/open-thread.provider';
import { ProjectListProvider } from '~/state/project-list/project-list.provider';
import { ServerConnectionProvider } from '~/state/server-connection/server-connection.provider';
import { SkillListProvider } from '~/state/skill-list/skill-list.provider';
import { ThreadChangesProvider } from '~/state/thread-changes/thread-changes.provider';
import { ThreadListProvider } from '~/state/thread-list/thread-list.provider';
import { ThreadPullRequestsProvider } from '~/state/thread-pull-requests/thread-pull-requests.provider';

/**
 * All the app's state, a slice in a provider of its own, as a store would hold it. The server's connection comes first: every slice
 * listens to it for the events that matter to it. The open thread comes after the lists, as it reads the agents to know which one is picked,
 * and what it changed comes last, with the comments on that.
 * Each takes what is inside as `children`, so a change to one draws again only what reads it.
 */
export function AppStateProvider({ children }: { readonly children: ReactNode }) {
  return (
    <ServerConnectionProvider>
      <ProjectListProvider>
        <ThreadListProvider>
          <AgentListProvider>
            <SkillListProvider>
              <McpServerListProvider>
                <AccessTokenListProvider>
                  <OpenThreadProvider>
                    <ThreadChangesProvider>
                      <ThreadPullRequestsProvider>
                        <LineCommentsProvider>{children}</LineCommentsProvider>
                      </ThreadPullRequestsProvider>
                    </ThreadChangesProvider>
                  </OpenThreadProvider>
                </AccessTokenListProvider>
              </McpServerListProvider>
            </SkillListProvider>
          </AgentListProvider>
        </ThreadListProvider>
      </ProjectListProvider>
    </ServerConnectionProvider>
  );
}
