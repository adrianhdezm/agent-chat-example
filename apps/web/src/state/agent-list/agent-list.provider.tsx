import { type ReactNode, useCallback, useMemo, useReducer, useRef } from 'react';

import type { NewAgent } from '@cortex/protocol';

import { showError } from '~/lib/error-toast';
import { HttpError } from '~/lib/http-error';
import { createAgent, deleteAgent, fetchAgents, updateAgent } from '~/services/agent.service';
import { fetchHarnesses } from '~/services/harness.service';
import { AgentListActionsContext, AgentListContext } from '~/state/agent-list/agent-list.context';
import { agentListReducer, emptyAgentList } from '~/state/agent-list/agent-list.reducer';

/** Holds the agents and the requests that change them. */
export function AgentListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(agentListReducer, emptyAgentList);
  const lastRefreshRef = useRef(0);

  const refresh = useCallback(async () => {
    lastRefreshRef.current += 1;
    const refreshId = lastRefreshRef.current;
    // Answers can come out of order, and only the latest request's counts. Every change is followed by one, as the server says so.
    const isLatest = (): boolean => refreshId === lastRefreshRef.current;
    try {
      const [agents, harnesses] = await Promise.all([fetchAgents(), fetchHarnesses()]);
      if (isLatest()) {
        dispatch({ type: 'loaded', agents, harnesses });
      }
    } catch (err) {
      if (isLatest()) {
        console.error('Could not load the agents', err);
        dispatch({ type: 'failed', error: 'Could not load the agents' });
        return false;
      }
    }
    return true;
  }, []);

  const save = useCallback(async (input: NewAgent, agentId?: string) => {
    try {
      const agent = await (agentId === undefined ? createAgent(input) : updateAgent(agentId, input));
      dispatch({ type: 'saved', agent });
      return undefined;
    } catch (err) {
      console.error('Could not save the agent', err);
      return err instanceof HttpError && err.status < 500 ? err.message : 'Could not save the agent';
    }
  }, []);

  const remove = useCallback(async (agentId: string) => {
    try {
      await deleteAgent(agentId);
      dispatch({ type: 'deleted', agentId });
    } catch (err) {
      console.error('Could not delete the agent', err);
      showError('Could not delete the agent');
    }
  }, []);

  const actions = useMemo(() => ({ refresh, save, remove }), [refresh, save, remove]);

  return (
    <AgentListContext value={state}>
      <AgentListActionsContext value={actions}>{children}</AgentListActionsContext>
    </AgentListContext>
  );
}
