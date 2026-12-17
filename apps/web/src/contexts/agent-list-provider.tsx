import { type ReactNode, useCallback, useMemo, useReducer, useRef } from 'react';

import type { NewAgent } from '@cortex/protocol';

import { AgentListContext } from '~/contexts/agent-list-context';
import { agentListReducer, emptyAgentList } from '~/lib/agent-list';
import * as api from '~/lib/api';
import { ApiError } from '~/lib/api-error';
import { showError } from '~/lib/error-toast';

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
      const [agents, harnesses] = await Promise.all([api.fetchAgents(), api.fetchHarnesses()]);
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
      const agent = await api.saveAgent(input, agentId);
      dispatch({ type: 'saved', agent });
      return undefined;
    } catch (err) {
      console.error('Could not save the agent', err);
      return err instanceof ApiError && err.status < 500 ? err.message : 'Could not save the agent';
    }
  }, []);

  const remove = useCallback(async (agentId: string) => {
    try {
      await api.deleteAgent(agentId);
      dispatch({ type: 'deleted', agentId });
    } catch (err) {
      console.error('Could not delete the agent', err);
      showError('Could not delete the agent');
    }
  }, []);

  const value = useMemo(() => ({ ...state, refresh, save, remove }), [state, refresh, save, remove]);

  return <AgentListContext value={value}>{children}</AgentListContext>;
}
