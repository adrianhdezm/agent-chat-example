import type { ReactNode } from 'react';
import { MemoryRouter, useInRouterContext } from 'react-router';

import { AgentListContext, type AgentListContextValue } from '~/contexts/agent-list-context';
import { EnvironmentListContext, type EnvironmentListContextValue } from '~/contexts/environment-list-context';
import { OpenThreadContext, type OpenThreadContextValue } from '~/contexts/open-thread-context';
import { ThreadListContext, type ThreadListContextValue } from '~/contexts/thread-list-context';
import { emptyAgentList } from '~/lib/agent-list';
import { emptyEnvironmentList } from '~/lib/environment-list';
import { noOpenThread } from '~/lib/open-thread';
import { emptyThreadList } from '~/lib/thread-list';

import { bothHarnesses, claude, codex, defaultEnvironment } from './stub-api';

const stubThreadList: ThreadListContextValue = {
  ...emptyThreadList,
  status: 'ready',
  refresh: () => Promise.resolve(true),
  create: () => Promise.resolve(undefined),
  remove: () => Promise.resolve(false)
};

const stubAgentList: AgentListContextValue = {
  ...emptyAgentList,
  status: 'ready',
  agents: [claude, codex],
  harnesses: bothHarnesses,
  refresh: () => Promise.resolve(true),
  save: () => Promise.resolve(undefined),
  remove: () => Promise.resolve()
};

const stubEnvironmentList: EnvironmentListContextValue = {
  ...emptyEnvironmentList,
  status: 'ready',
  environments: [defaultEnvironment],
  refresh: () => Promise.resolve(true),
  save: () => Promise.resolve('Not in this test'),
  setUp: () => Promise.resolve()
};

const stubOpenThread: OpenThreadContextValue = {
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
  readonly threads?: Partial<ThreadListContextValue>;
  readonly open?: Partial<OpenThreadContextValue>;
  readonly agents?: Partial<AgentListContextValue>;
  readonly environments?: Partial<EnvironmentListContextValue>;
  readonly children: ReactNode;
}

/**
 * The contexts the components read, without a server: connected, with the built-in agents, and empty but for what the test passes. Also
 * a router for their links, unless the test has one.
 */
export function StubContexts({ threads, open, agents, environments, children }: StubContextsProps) {
  const isRouted = useInRouterContext();
  const screen = (
    <ThreadListContext value={{ ...stubThreadList, ...threads }}>
      <AgentListContext value={{ ...stubAgentList, ...agents }}>
        <EnvironmentListContext value={{ ...stubEnvironmentList, ...environments }}>
          <OpenThreadContext value={{ ...stubOpenThread, ...open }}>{children}</OpenThreadContext>
        </EnvironmentListContext>
      </AgentListContext>
    </ThreadListContext>
  );
  return isRouted ? screen : <MemoryRouter>{screen}</MemoryRouter>;
}
