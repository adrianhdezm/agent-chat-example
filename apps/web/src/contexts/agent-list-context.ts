import { createContext, useContext } from 'react';

import type { NewAgent } from '@agent-chat/protocol';

import type { AgentListState } from '~/lib/agent-list';

export interface AgentListContextValue extends AgentListState {
  /** Reads the agents, and what the server can run them on. */
  readonly refresh: () => Promise<void>;
  /** Creates an agent, or changes the one with the id. Says why when it could not. */
  readonly save: (input: NewAgent, agentId?: string) => Promise<string | undefined>;
  readonly remove: (agentId: string) => Promise<void>;
  readonly openManager: () => void;
  readonly closeManager: () => void;
}

export const AgentListContext = createContext<AgentListContextValue | null>(null);

/** The agents, from the nearest `AgentListProvider`. */
export function useAgentList(): AgentListContextValue {
  const agentList = useContext(AgentListContext);
  if (!agentList) {
    throw new Error('useAgentList needs an AgentListProvider above it');
  }
  return agentList;
}
