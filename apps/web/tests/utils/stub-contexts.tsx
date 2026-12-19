import type { ReactNode } from 'react';
import { MemoryRouter, useInRouterContext } from 'react-router';

import { type AgentListActions, AgentListActionsContext, AgentListContext } from '~/state/agent-list/agent-list.context';
import { type AgentListState, emptyAgentList } from '~/state/agent-list/agent-list.reducer';
import {
  type EnvironmentListActions,
  EnvironmentListActionsContext,
  EnvironmentListContext
} from '~/state/environment-list/environment-list.context';
import { type EnvironmentListState, emptyEnvironmentList } from '~/state/environment-list/environment-list.reducer';
import {
  type OpenThreadActions,
  OpenThreadActionsContext,
  OpenThreadContext,
  OpenThreadSummaryContext,
  type OpenThreadValue
} from '~/state/open-thread/open-thread.context';
import { noOpenThread } from '~/state/open-thread/open-thread.reducer';
import { type ThreadListActions, ThreadListActionsContext, ThreadListContext } from '~/state/thread-list/thread-list.context';
import { type ThreadListState, emptyThreadList } from '~/state/thread-list/thread-list.reducer';

import { bothHarnesses, claude, codex, defaultEnvironment } from './stub-api';

/** A slice as a test stubs it: what it holds and what changes it, in one. */
export type ThreadListStub = ThreadListState & ThreadListActions;
export type AgentListStub = AgentListState & AgentListActions;
export type EnvironmentListStub = EnvironmentListState & EnvironmentListActions;
export type OpenThreadStub = OpenThreadValue & OpenThreadActions;

const stubThreadList: ThreadListStub = {
  ...emptyThreadList,
  status: 'ready',
  refresh: () => Promise.resolve(true),
  create: () => Promise.resolve(undefined),
  remove: () => Promise.resolve(false)
};

const stubAgentList: AgentListStub = {
  ...emptyAgentList,
  status: 'ready',
  agents: [claude, codex],
  harnesses: bothHarnesses,
  refresh: () => Promise.resolve(true),
  save: () => Promise.resolve(undefined),
  remove: () => Promise.resolve()
};

const stubEnvironmentList: EnvironmentListStub = {
  ...emptyEnvironmentList,
  status: 'ready',
  environments: [defaultEnvironment],
  refresh: () => Promise.resolve(true),
  save: () => Promise.resolve('Not in this test'),
  setUp: () => Promise.resolve()
};

const stubOpenThread: OpenThreadStub = {
  ...noOpenThread,
  isConnected: true,
  open: () => undefined,
  close: () => undefined,
  send: () => undefined,
  stop: () => undefined,
  chooseAgent: () => undefined,
  chooseEnvironment: () => undefined,
  chooseBranch: () => undefined
};

interface StubContextsProps {
  readonly threads?: Partial<ThreadListStub>;
  readonly open?: Partial<OpenThreadStub>;
  readonly agents?: Partial<AgentListStub>;
  readonly environments?: Partial<EnvironmentListStub>;
  readonly children: ReactNode;
}

/**
 * The contexts the components read, without a server: connected, with the built-in agents, and empty but for what the test passes. Each
 * slice's state and actions come from the one object, as a component would not know which context they are in. Also a router for their
 * links, unless the test has one.
 */
export function StubContexts({ threads, open, agents, environments, children }: StubContextsProps) {
  const isRouted = useInRouterContext();
  const threadList: ThreadListStub = { ...stubThreadList, ...threads };
  const agentList: AgentListStub = { ...stubAgentList, ...agents };
  const environmentList: EnvironmentListStub = { ...stubEnvironmentList, ...environments };
  const openThread: OpenThreadStub = { ...stubOpenThread, ...open };
  const screen = (
    <ThreadListContext value={threadList}>
      <ThreadListActionsContext value={threadList}>
        <AgentListContext value={agentList}>
          <AgentListActionsContext value={agentList}>
            <EnvironmentListContext value={environmentList}>
              <EnvironmentListActionsContext value={environmentList}>
                <OpenThreadContext value={openThread}>
                  <OpenThreadSummaryContext value={openThread}>
                    <OpenThreadActionsContext value={openThread}>{children}</OpenThreadActionsContext>
                  </OpenThreadSummaryContext>
                </OpenThreadContext>
              </EnvironmentListActionsContext>
            </EnvironmentListContext>
          </AgentListActionsContext>
        </AgentListContext>
      </ThreadListActionsContext>
    </ThreadListContext>
  );
  return isRouted ? screen : <MemoryRouter>{screen}</MemoryRouter>;
}
