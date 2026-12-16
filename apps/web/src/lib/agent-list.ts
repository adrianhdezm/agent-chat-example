import type { Agent, Harnesses } from '@agent-chat/protocol';

/** The agents a thread can be with, and why the last request about them failed. */
export interface AgentListState {
  /** Whether the server's agents are in. */
  readonly status: 'loading' | 'ready' | 'failed';
  /** The built-in ones first, then by name. */
  readonly agents: readonly Agent[];
  /** What the server can run an agent on; null until it says. */
  readonly harnesses: Harnesses | null;
  /** Whether the screen to manage them is open. */
  readonly isManaging: boolean;
  readonly error: string | null;
}

export type AgentListAction =
  | { readonly type: 'loaded'; readonly agents: readonly Agent[]; readonly harnesses: Harnesses }
  | { readonly type: 'saved'; readonly agent: Agent }
  | { readonly type: 'deleted'; readonly agentId: string }
  | { readonly type: 'failed'; readonly error: string }
  | { readonly type: 'manager_opened' }
  | { readonly type: 'manager_closed' };

export const emptyAgentList: AgentListState = { status: 'loading', agents: [], harnesses: null, isManaging: false, error: null };

/** The order the server lists them in. */
function inOrder(agents: readonly Agent[]): readonly Agent[] {
  return agents.toSorted((one, other) => Number(other.isBuiltIn) - Number(one.isBuiltIn) || one.name.localeCompare(other.name));
}

/** A request that fails leaves the agents as they were; the next that succeeds clears the error. */
export function agentListReducer(state: AgentListState, action: AgentListAction): AgentListState {
  switch (action.type) {
    case 'loaded':
      return { ...state, status: 'ready', agents: action.agents, harnesses: action.harnesses, error: null };
    case 'saved': {
      const others = state.agents.filter(({ id }) => id !== action.agent.id);
      return { ...state, agents: inOrder([...others, action.agent]), error: null };
    }
    case 'deleted':
      return { ...state, agents: state.agents.filter(({ id }) => id !== action.agentId), error: null };
    case 'failed':
      return { ...state, status: state.status === 'ready' ? 'ready' : 'failed', error: action.error };
    case 'manager_opened':
      return { ...state, isManaging: true };
    case 'manager_closed':
      return { ...state, isManaging: false, error: null };
  }
}

/** Whether the server can run the agent: it has the credentials of its harness. */
export function isAvailable({ harness }: Pick<Agent, 'harness'>, harnesses: Harnesses | null): boolean {
  return harnesses?.harnesses.some(({ id, isAvailable: isSetUp }) => id === harness && isSetUp) === true;
}
