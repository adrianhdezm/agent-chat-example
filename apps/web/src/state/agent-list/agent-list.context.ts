import type { Agent, AgentChanges, HarnessChanges, HarnessId, NewAgent } from '@cortex/protocol';

import type { ActionResult } from '~/lib/action-result';
import type { AgentListState } from '~/state/agent-list/agent-list.reducer';
import { createStateContext } from '~/state/create-state-context';

/**
 * What changes the agents. The same functions for as long as the provider is there. Each says how it ended; the provider has shown
 * why it failed, but for `refresh`, whose list says it, and `save` and `change`, whose forms do.
 */
export interface AgentListActions {
  /** Reads the agents, and what the server can run them on. */
  readonly refresh: () => Promise<ActionResult>;
  /** Creates an agent, or changes the one with the id. */
  readonly save: (input: NewAgent, agentId?: string) => Promise<ActionResult<Agent>>;
  /** Changes only what is given of an agent, as the skills of a built-in one, of which nothing else can change. */
  readonly change: (agentId: string, changes: AgentChanges) => Promise<ActionResult<Agent>>;
  /** Picks what threads run on unless something else is picked: the harness of new ones, or the model of a harness. */
  readonly changeHarness: (harnessId: HarnessId, changes: HarnessChanges) => Promise<ActionResult>;
  /** Has the server try the login of each harness again. */
  readonly checkHarnesses: () => Promise<ActionResult>;
  readonly remove: (agentId: string) => Promise<ActionResult>;
}

/** The agents, from the nearest `AgentListProvider`. */
export const [AgentListContext, useAgentList] = createStateContext<AgentListState>('useAgentList', 'AgentListProvider');

/** What changes them, from the same provider. */
export const [AgentListActionsContext, useAgentListActions] = createStateContext<AgentListActions>(
  'useAgentListActions',
  'AgentListProvider'
);
