import type { Agent, NewAgent } from '@cortex/protocol';

import type { ActionResult } from '~/lib/action-result';
import type { AgentListState } from '~/state/agent-list/agent-list.reducer';
import { createStateContext } from '~/state/create-state-context';

/**
 * What changes the agents. The same functions for as long as the provider is there. Each says how it ended; the provider has shown
 * why it failed, but for `refresh`, whose list says it, and `save`, whose form does.
 */
export interface AgentListActions {
  /** Reads the agents, and what the server can run them on. */
  readonly refresh: () => Promise<ActionResult>;
  /** Creates an agent, or changes the one with the id. */
  readonly save: (input: NewAgent, agentId?: string) => Promise<ActionResult<Agent>>;
  readonly remove: (agentId: string) => Promise<ActionResult>;
}

/** The agents, from the nearest `AgentListProvider`. */
export const [AgentListContext, useAgentList] = createStateContext<AgentListState>('useAgentList', 'AgentListProvider');

/** What changes them, from the same provider. */
export const [AgentListActionsContext, useAgentListActions] = createStateContext<AgentListActions>(
  'useAgentListActions',
  'AgentListProvider'
);
