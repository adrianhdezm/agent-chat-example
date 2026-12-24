import type { ReactNode } from 'react';
import { MemoryRouter, useInRouterContext } from 'react-router';

import { failed, succeeded } from '~/lib/action-result';
import { type AgentListActions, AgentListActionsContext, AgentListContext } from '~/state/agent-list/agent-list.context';
import { type AgentListState, emptyAgentList } from '~/state/agent-list/agent-list.reducer';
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
import { type ThreadListActions, ThreadListActionsContext, ThreadListContext } from '~/state/thread-list/thread-list.context';
import { type ThreadListState, emptyThreadList } from '~/state/thread-list/thread-list.reducer';

import { bothHarnesses, claude, codex } from './stub-api';

/** A slice as a test stubs it: what it holds and what changes it, in one. */
export type ThreadListStub = ThreadListState & ThreadListActions;
export type ProjectListStub = ProjectListState & ProjectListActions;
export type AgentListStub = AgentListState & AgentListActions;
export type SkillListStub = SkillListState & SkillListActions;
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
  remove: () => Promise.resolve(succeeded())
};

const stubSkillList: SkillListStub = {
  ...emptySkillList,
  status: 'ready',
  refresh: () => Promise.resolve(succeeded()),
  save: () => Promise.resolve(failed('Could not save the skill')),
  remove: () => Promise.resolve(succeeded())
};

const stubOpenThread: OpenThreadStub = {
  ...noOpenThread,
  isConnected: true,
  open: () => undefined,
  close: () => undefined,
  send: () => undefined,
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

interface StubContextsProps {
  readonly threads?: Partial<ThreadListStub>;
  readonly projects?: Partial<ProjectListStub>;
  readonly open?: Partial<OpenThreadStub>;
  readonly agents?: Partial<AgentListStub>;
  readonly skills?: Partial<SkillListStub>;
  readonly children: ReactNode;
}

/**
 * The contexts the components read, without a server: connected, with the built-in agents, and empty but for what the test passes. Each
 * slice's state and actions come from the one object, as a component would not know which context they are in. Also a router for their
 * links, unless the test has one.
 */
export function StubContexts({ threads, projects, open, agents, skills, children }: StubContextsProps) {
  const isRouted = useInRouterContext();
  const threadList: ThreadListStub = { ...stubThreadList, ...threads };
  const projectList: ProjectListStub = { ...stubProjectList, ...projects };
  const agentList: AgentListStub = { ...stubAgentList, ...agents };
  const skillList: SkillListStub = { ...stubSkillList, ...skills };
  const openThread: OpenThreadStub = { ...stubOpenThread, ...open };
  const screen = (
    <ProjectListContext value={projectList}>
      <ProjectListActionsContext value={projectList}>
        <ThreadListContext value={threadList}>
          <ThreadListActionsContext value={threadList}>
            <AgentListContext value={agentList}>
              <AgentListActionsContext value={agentList}>
                <SkillListContext value={skillList}>
                  <SkillListActionsContext value={skillList}>
                    <OpenThreadContext value={openThread}>
                      <OpenThreadSummaryContext value={openThread}>
                        <OpenThreadActionsContext value={openThread}>{children}</OpenThreadActionsContext>
                      </OpenThreadSummaryContext>
                    </OpenThreadContext>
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
