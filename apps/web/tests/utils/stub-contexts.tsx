import type { ReactNode } from 'react';
import { MemoryRouter, useInRouterContext } from 'react-router';

import { failed, succeeded } from '~/lib/action-result';
import {
  type AccessTokenListActions,
  AccessTokenListActionsContext,
  AccessTokenListContext
} from '~/state/access-token-list/access-token-list.context';
import { type AccessTokenListState, emptyAccessTokenList } from '~/state/access-token-list/access-token-list.reducer';
import { type AgentListActions, AgentListActionsContext, AgentListContext } from '~/state/agent-list/agent-list.context';
import { type AgentListState, emptyAgentList } from '~/state/agent-list/agent-list.reducer';
import { LineCommentsProvider } from '~/state/line-comments/line-comments.provider';
import {
  type McpServerListActions,
  McpServerListActionsContext,
  McpServerListContext
} from '~/state/mcp-server-list/mcp-server-list.context';
import { type McpServerListState, emptyMcpServerList } from '~/state/mcp-server-list/mcp-server-list.reducer';
import {
  type OpenThreadActions,
  OpenThreadActionsContext,
  OpenThreadContext,
  OpenThreadSummaryContext,
  type OpenThreadValue
} from '~/state/open-thread/open-thread.context';
import { noOpenThread } from '~/state/open-thread/open-thread.reducer';
import { type ProjectListActions, ProjectListActionsContext, ProjectListContext } from '~/state/project-list/project-list.context';
import { type ProjectListState, emptyProjectList } from '~/state/project-list/project-list.reducer';
import { type ServerConnection, ServerConnectionContext } from '~/state/server-connection/server-connection.context';
import { type SkillListActions, SkillListActionsContext, SkillListContext } from '~/state/skill-list/skill-list.context';
import { type SkillListState, emptySkillList } from '~/state/skill-list/skill-list.reducer';
import {
  type ThreadChangesActions,
  ThreadChangesActionsContext,
  ThreadChangesContext
} from '~/state/thread-changes/thread-changes.context';
import { type ThreadChangesState, noThreadChanges } from '~/state/thread-changes/thread-changes.reducer';
import { type ThreadListActions, ThreadListActionsContext, ThreadListContext } from '~/state/thread-list/thread-list.context';
import { type ThreadListState, emptyThreadList } from '~/state/thread-list/thread-list.reducer';
import {
  type ThreadPullRequestsActions,
  ThreadPullRequestsActionsContext,
  ThreadPullRequestsContext
} from '~/state/thread-pull-requests/thread-pull-requests.context';
import { type ThreadPullRequestsState, noThreadPullRequests } from '~/state/thread-pull-requests/thread-pull-requests.reducer';

import { bothHarnesses, claude, codex } from './stub-api';

/** A slice as a test stubs it: what it holds and what changes it, in one. */
export type ThreadListStub = ThreadListState & ThreadListActions;
export type ProjectListStub = ProjectListState & ProjectListActions;
export type AgentListStub = AgentListState & AgentListActions;
export type SkillListStub = SkillListState & SkillListActions;
export type McpServerListStub = McpServerListState & McpServerListActions;
export type AccessTokenListStub = AccessTokenListState & AccessTokenListActions;
export type ThreadChangesStub = ThreadChangesState & ThreadChangesActions;
export type ThreadPullRequestsStub = ThreadPullRequestsState & ThreadPullRequestsActions;
export type OpenThreadStub = OpenThreadValue & OpenThreadActions;

const stubThreadList: ThreadListStub = {
  ...emptyThreadList,
  status: 'ready',
  refresh: () => Promise.resolve(succeeded()),
  create: () => Promise.resolve(failed('Could not create a thread')),
  rename: () => Promise.resolve(failed('Could not rename the thread')),
  remove: () => Promise.resolve(failed('Could not delete the thread'))
};

const stubProjectList: ProjectListStub = {
  ...emptyProjectList,
  status: 'ready',
  refresh: () => Promise.resolve(succeeded()),
  create: () => Promise.resolve(failed('Could not create the project')),
  rename: () => Promise.resolve(failed('Could not rename the project')),
  remove: () => Promise.resolve(failed('Could not delete the project')),
  connectRepository: () => Promise.resolve(failed('Could not connect the repository')),
  updateRepository: () => Promise.resolve(succeeded()),
  retryRepository: () => Promise.resolve(succeeded()),
  disconnectRepository: () => Promise.resolve(succeeded()),
  fold: () => undefined
};

const stubAgentList: AgentListStub = {
  ...emptyAgentList,
  status: 'ready',
  agents: [claude, codex],
  harnesses: bothHarnesses,
  refresh: () => Promise.resolve(succeeded()),
  save: () => Promise.resolve(failed('Could not save the agent')),
  change: () => Promise.resolve(failed('Could not save the agent')),
  changeHarness: () => Promise.resolve(succeeded()),
  checkHarnesses: () => Promise.resolve(succeeded()),
  remove: () => Promise.resolve(succeeded())
};

const stubSkillList: SkillListStub = {
  ...emptySkillList,
  status: 'ready',
  refresh: () => Promise.resolve(succeeded()),
  save: () => Promise.resolve(failed('Could not save the skill')),
  remove: () => Promise.resolve(succeeded())
};

const stubMcpServerList: McpServerListStub = {
  ...emptyMcpServerList,
  status: 'ready',
  refresh: () => Promise.resolve(succeeded()),
  create: () => Promise.resolve(failed('Could not save the MCP server')),
  change: () => Promise.resolve(failed('Could not save the MCP server')),
  remove: () => Promise.resolve(succeeded())
};

const stubAccessTokenList: AccessTokenListStub = {
  ...emptyAccessTokenList,
  status: 'ready',
  refresh: () => Promise.resolve(succeeded()),
  create: () => Promise.resolve(failed('Could not save the token')),
  change: () => Promise.resolve(failed('Could not save the token')),
  remove: () => Promise.resolve(succeeded())
};

const stubOpenThread: OpenThreadStub = {
  ...noOpenThread,
  isConnected: true,
  open: () => undefined,
  close: () => undefined,
  send: () => undefined,
  sendAside: () => undefined,
  stop: () => undefined,
  rewind: () => undefined,
  updateSkills: () => undefined,
  sendNow: () => undefined,
  unqueue: () => undefined,
  editQueued: () => undefined,
  chooseAgent: () => undefined,
  chooseModel: () => undefined,
  chooseEffort: () => undefined,
  undoSwitch: () => undefined
};

const stubThreadChanges: ThreadChangesStub = {
  ...noThreadChanges,
  refresh: () => Promise.resolve(succeeded()),
  show: () => undefined,
  hide: () => undefined
};

const stubThreadPullRequests: ThreadPullRequestsStub = {
  ...noThreadPullRequests,
  refresh: () => Promise.resolve(succeeded()),
  push: () => Promise.resolve(succeeded())
};

interface StubContextsProps {
  readonly pullRequests?: Partial<ThreadPullRequestsStub>;
  readonly changes?: Partial<ThreadChangesStub>;
  readonly threads?: Partial<ThreadListStub>;
  readonly projects?: Partial<ProjectListStub>;
  readonly open?: Partial<OpenThreadStub>;
  readonly agents?: Partial<AgentListStub>;
  readonly skills?: Partial<SkillListStub>;
  readonly mcpServers?: Partial<McpServerListStub>;
  readonly accessTokens?: Partial<AccessTokenListStub>;
  readonly children: ReactNode;
}

/**
 * The contexts the components read, without a server: connected, with the built-in agents, and empty but for what the test passes. Each
 * slice's state and actions come from the one object, as a component would not know which context they are in. Also a router for their
 * links, unless the test has one. The comments on lines are the real ones: only the browser keeps them.
 */
export function StubContexts({
  pullRequests,
  changes,
  threads,
  projects,
  open,
  agents,
  skills,
  mcpServers,
  accessTokens,
  children
}: StubContextsProps) {
  const isRouted = useInRouterContext();
  const threadList: ThreadListStub = { ...stubThreadList, ...threads };
  const projectList: ProjectListStub = { ...stubProjectList, ...projects };
  const agentList: AgentListStub = { ...stubAgentList, ...agents };
  const skillList: SkillListStub = { ...stubSkillList, ...skills };
  const mcpServerList: McpServerListStub = { ...stubMcpServerList, ...mcpServers };
  const accessTokenList: AccessTokenListStub = { ...stubAccessTokenList, ...accessTokens };
  const openThread: OpenThreadStub = { ...stubOpenThread, ...open };
  const threadChanges: ThreadChangesStub = { ...stubThreadChanges, ...changes };
  const threadPullRequests: ThreadPullRequestsStub = { ...stubThreadPullRequests, ...pullRequests };
  const screen = (
    <ProjectListContext value={projectList}>
      <ProjectListActionsContext value={projectList}>
        <ThreadListContext value={threadList}>
          <ThreadListActionsContext value={threadList}>
            <AgentListContext value={agentList}>
              <AgentListActionsContext value={agentList}>
                <SkillListContext value={skillList}>
                  <SkillListActionsContext value={skillList}>
                    <McpServerListContext value={mcpServerList}>
                      <McpServerListActionsContext value={mcpServerList}>
                        <AccessTokenListContext value={accessTokenList}>
                          <AccessTokenListActionsContext value={accessTokenList}>
                            <OpenThreadContext value={openThread}>
                              <OpenThreadSummaryContext value={openThread}>
                                <OpenThreadActionsContext value={openThread}>
                                  <ThreadChangesContext value={threadChanges}>
                                    <ThreadChangesActionsContext value={threadChanges}>
                                      <ThreadPullRequestsContext value={threadPullRequests}>
                                        <ThreadPullRequestsActionsContext value={threadPullRequests}>
                                          <LineCommentsProvider>{children}</LineCommentsProvider>
                                        </ThreadPullRequestsActionsContext>
                                      </ThreadPullRequestsContext>
                                    </ThreadChangesActionsContext>
                                  </ThreadChangesContext>
                                </OpenThreadActionsContext>
                              </OpenThreadSummaryContext>
                            </OpenThreadContext>
                          </AccessTokenListActionsContext>
                        </AccessTokenListContext>
                      </McpServerListActionsContext>
                    </McpServerListContext>
                  </SkillListActionsContext>
                </SkillListContext>
              </AgentListActionsContext>
            </AgentListContext>
          </ThreadListActionsContext>
        </ThreadListContext>
      </ProjectListActionsContext>
    </ProjectListContext>
  );
  return isRouted ? screen : <MemoryRouter>{screen}</MemoryRouter>;
}

const offline: ServerConnection = { isConnected: false, sendCommand: () => undefined, listen: () => () => undefined };

/** A server connection that never connects, for a slice's provider whose test asks for its list itself. */
export function OfflineConnection({ children }: { readonly children: ReactNode }) {
  return <ServerConnectionContext value={offline}>{children}</ServerConnectionContext>;
}
