import { type Dispatch, useCallback, useMemo } from 'react';

import type { ClientCommand } from '@cortex/protocol';

import { useAgentList } from '~/state/agent-list/agent-list.context';
import { useEnvironmentList } from '~/state/environment-list/environment-list.context';
import { openEnvironments } from '~/state/environment-list/environment-list.selectors';
import type { OpenThreadActions } from '~/state/open-thread/open-thread.context';
import type { OpenThreadAction, OpenThreadState } from '~/state/open-thread/open-thread.reducer';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';

interface ThreadChoice {
  /** What is picked, of what can still be. */
  readonly chosen: Pick<OpenThreadState, 'chosenAgentId' | 'chosenEnvironmentId'>;
  /** The same functions for as long as the provider is there. */
  readonly choose: Pick<OpenThreadActions, 'chooseAgent' | 'chooseEnvironment' | 'chooseBranch'>;
  /** What goes with the first message. The server refuses another one after, so nothing goes with those. */
  readonly choice: Pick<Extract<ClientCommand, { type: 'send' }>, 'agentId' | 'environmentId' | 'branch'>;
}

/** What was picked for the open thread. An agent that was deleted since, or an environment that was archived, is picked no longer. */
export function useThreadChoice(state: OpenThreadState, dispatch: Dispatch<OpenThreadAction>): ThreadChoice {
  const { agents } = useAgentList();
  const { environments } = useEnvironmentList();
  const chosenAgentId = agents.find(({ id }) => id === state.chosenAgentId)?.id ?? null;
  const chosenEnvironmentId = openEnvironments(environments).find(({ id }) => id === state.chosenEnvironmentId)?.id ?? null;
  const { chosenBranch } = state;
  const isOver = hasMessages(state);

  const choice = useMemo(
    () =>
      isOver
        ? {}
        : {
            agentId: chosenAgentId ?? undefined,
            environmentId: chosenEnvironmentId ?? undefined,
            // Of an environment, and of no other.
            branch: chosenEnvironmentId === null ? undefined : (chosenBranch ?? undefined)
          },
    [isOver, chosenAgentId, chosenEnvironmentId, chosenBranch]
  );
  const chooseAgent = useCallback(
    (agentId: string) => {
      dispatch({ type: 'agent_chosen', agentId });
    },
    [dispatch]
  );
  const chooseEnvironment = useCallback(
    (environmentId: string) => {
      dispatch({ type: 'environment_chosen', environmentId });
    },
    [dispatch]
  );
  const chooseBranch = useCallback(
    (branch: string | null) => {
      dispatch({ type: 'branch_chosen', branch });
    },
    [dispatch]
  );
  const choose = useMemo(() => ({ chooseAgent, chooseEnvironment, chooseBranch }), [chooseAgent, chooseEnvironment, chooseBranch]);
  return { chosen: { chosenAgentId, chosenEnvironmentId }, choose, choice };
}
