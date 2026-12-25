import type { Agent, Harnesses } from '@cortex/protocol';

/** The agents a thread can be with. */
export interface AgentListState {
  /** Whether the server's agents are in. */
  readonly status: 'loading' | 'ready' | 'failed';
  /** The built-in ones first, then by name. */
  readonly agents: readonly Agent[];
  /** What the server can run an agent on; null until it says. */
  readonly harnesses: Harnesses | null;
  /** Why they could not be loaded, when the status is `failed`. */
  readonly error: string | null;
}

export type AgentListAction =
  | { readonly type: 'loaded'; readonly agents: readonly Agent[]; readonly harnesses: Harnesses }
  | { readonly type: 'saved'; readonly agent: Agent }
  | { readonly type: 'harnesses_changed'; readonly harnesses: Harnesses }
  | { readonly type: 'deleted'; readonly agentId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptyAgentList: AgentListState = { status: 'loading', agents: [], harnesses: null, error: null };

/** Compares names as people do, which the server's database cannot: "Helper 2" comes before "Helper 10". */
const collator = new Intl.Collator(undefined, { numeric: true });

/** Puts what is built in first, then the rest by name. */
function byName(one: Agent, other: Agent): number {
  return Number(other.isBuiltIn) - Number(one.isBuiltIn) || collator.compare(one.name, other.name);
}

/** Once the agents are in, they stay as they are when they cannot be read again. */
export function agentListReducer(state: AgentListState, action: AgentListAction): AgentListState {
  switch (action.type) {
    case 'loaded':
      return { ...state, status: 'ready', agents: action.agents.toSorted(byName), harnesses: action.harnesses, error: null };
    case 'saved': {
      const others = state.agents.filter(({ id }) => id !== action.agent.id);
      return { ...state, agents: [...others, action.agent].toSorted(byName) };
    }
    case 'harnesses_changed':
      return { ...state, harnesses: action.harnesses };
    case 'deleted':
      return { ...state, agents: state.agents.filter(({ id }) => id !== action.agentId) };
    case 'failed':
      return state.status === 'ready' ? state : { ...state, status: 'failed', error: action.error };
  }
}
