import type { Agent, Harnesses } from '@cortex/protocol';

import { byName } from '~/lib/by-name';
import { HARNESS_NAME } from '~/lib/harness-name';

/** The agents a thread can be with, and why the last request about them failed. */
export interface AgentListState {
  /** Whether the server's agents are in. */
  readonly status: 'loading' | 'ready' | 'failed';
  /** The built-in ones first, then by name. */
  readonly agents: readonly Agent[];
  /** What the server can run an agent on; null until it says. */
  readonly harnesses: Harnesses | null;
  readonly error: string | null;
}

export type AgentListAction =
  | { readonly type: 'loaded'; readonly agents: readonly Agent[]; readonly harnesses: Harnesses }
  | { readonly type: 'saved'; readonly agent: Agent }
  | { readonly type: 'deleted'; readonly agentId: string }
  | { readonly type: 'failed'; readonly error: string };

export const emptyAgentList: AgentListState = { status: 'loading', agents: [], harnesses: null, error: null };

/** A request that fails leaves the agents as they were; the next that succeeds clears the error. */
export function agentListReducer(state: AgentListState, action: AgentListAction): AgentListState {
  switch (action.type) {
    case 'loaded':
      return { ...state, status: 'ready', agents: action.agents.toSorted(byName), harnesses: action.harnesses, error: null };
    case 'saved': {
      const others = state.agents.filter(({ id }) => id !== action.agent.id);
      return { ...state, agents: [...others, action.agent].toSorted(byName), error: null };
    }
    case 'deleted':
      return { ...state, agents: state.agents.filter(({ id }) => id !== action.agentId), error: null };
    case 'failed':
      return { ...state, status: state.status === 'ready' ? 'ready' : 'failed', error: action.error };
  }
}

/** What an agent runs on, with which model, and whether it only reads. */
export function describeAgent({ harness, model, canWrite }: Pick<Agent, 'harness' | 'model' | 'canWrite'>): string {
  return `${HARNESS_NAME[harness]}, ${model ?? 'default model'}${canWrite ? '' : ', read-only'}`;
}

/** Whether the server can run the agent: it has the credentials of its harness. */
export function isAvailable({ harness }: Pick<Agent, 'harness'>, harnesses: Harnesses | null): boolean {
  return harnesses?.harnesses.some(({ id, isAvailable: isSetUp }) => id === harness && isSetUp) === true;
}
