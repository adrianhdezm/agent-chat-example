import type { NewAgent } from '@cortex/protocol';

import type { AgentListState } from '~/state/agent-list/agent-list.reducer';
import { createStateContext } from '~/state/create-state-context';

/** What changes the agents. The same functions for as long as the provider is there. */
export interface AgentListActions {
  /** Reads the agents, and what the server can run them on. False when it could not. */
  readonly refresh: () => Promise<boolean>;
  /** Creates an agent, or changes the one with the id. Says why when it could not. */
  readonly save: (input: NewAgent, agentId?: string) => Promise<string | undefined>;
  readonly remove: (agentId: string) => Promise<void>;
}

/** The agents, from the nearest `AgentListProvider`. */
export const [AgentListContext, useAgentList] = createStateContext<AgentListState>('useAgentList', 'AgentListProvider');

/** What changes them, from the same provider. */
export const [AgentListActionsContext, useAgentListActions] = createStateContext<AgentListActions>(
  'useAgentListActions',
  'AgentListProvider'
);
