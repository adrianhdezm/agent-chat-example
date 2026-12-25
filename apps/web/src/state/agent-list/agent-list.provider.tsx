import { type ReactNode, useCallback, useMemo, useReducer } from 'react';

import type { AgentChanges, NewAgent, ServerEvent } from '@cortex/protocol';

import { t } from '~/i18n/i18n';
import { failed, succeeded } from '~/lib/action-result';
import { showError } from '~/lib/error-toast';
import { HttpError } from '~/lib/http-error';
import { AgentService } from '~/services/agent.service';
import { HarnessService } from '~/services/harness.service';
import { AgentListActionsContext, AgentListContext } from '~/state/agent-list/agent-list.context';
import { useHarnessActions } from '~/state/agent-list/agent-list.harnesses';
import { agentListReducer, emptyAgentList } from '~/state/agent-list/agent-list.reducer';
import { refreshList } from '~/state/refresh-lists';
import { useServerEvent } from '~/state/server-connection/server-connection.context';
import { useListRefresh } from '~/state/use-list-refresh';

/** The events after which the agents are read again: a server that started again may have other logins too. */
const REFRESH_EVENTS: readonly ServerEvent['type'][] = ['connected', 'agents_changed', 'harnesses_changed'];

const agentService = new AgentService();
const harnessService = new HarnessService();

async function loadAgents() {
  const [agents, harnesses] = await Promise.all([agentService.list(), harnessService.list()]);
  return { type: 'loaded' as const, agents, harnesses };
}

/** Holds the agents and the requests that change them, and reads them again when the server says they changed. */
export function AgentListProvider({ children }: { readonly children: ReactNode }) {
  const [state, dispatch] = useReducer(agentListReducer, emptyAgentList);
  const { refresh, markChanged } = useListRefresh(loadAgents, dispatch, t('agents.loadError'));

  useServerEvent((event) => {
    if (REFRESH_EVENTS.includes(event.type)) {
      void refreshList({ status: state.status, refresh });
    }
  });

  // Its form says why it could not, so it shows no toast.
  const save = useCallback(
    async (input: NewAgent, agentId?: string) => {
      try {
        const agent = await (agentId === undefined ? agentService.create(input) : agentService.update(agentId, input));
        markChanged();
        dispatch({ type: 'saved', agent });
        return succeeded(agent);
      } catch (err) {
        console.error('Could not save the agent', err);
        return failed(err instanceof HttpError && err.status < 500 ? err.message : t('agents.saveError'));
      }
    },
    [markChanged]
  );

  // As `save`, for a part of an agent.
  const change = useCallback(
    async (agentId: string, changes: AgentChanges) => {
      try {
        const agent = await agentService.update(agentId, changes);
        markChanged();
        dispatch({ type: 'saved', agent });
        return succeeded(agent);
      } catch (err) {
        console.error('Could not change the agent', err);
        return failed(err instanceof HttpError && err.status < 500 ? err.message : t('agents.saveError'));
      }
    },
    [markChanged]
  );

  const { changeHarness, checkHarnesses } = useHarnessActions(dispatch, markChanged);

  const remove = useCallback(
    async (agentId: string) => {
      try {
        await agentService.delete(agentId);
        markChanged();
        dispatch({ type: 'deleted', agentId });
        return succeeded();
      } catch (err) {
        console.error('Could not delete the agent', err);
        showError(t('agents.deleteError'));
        return failed(t('agents.deleteError'));
      }
    },
    [markChanged]
  );

  const actions = useMemo(
    () => ({ refresh, save, change, changeHarness, checkHarnesses, remove }),
    [refresh, save, change, changeHarness, checkHarnesses, remove]
  );

  return (
    <AgentListContext value={state}>
      <AgentListActionsContext value={actions}>{children}</AgentListActionsContext>
    </AgentListContext>
  );
}
