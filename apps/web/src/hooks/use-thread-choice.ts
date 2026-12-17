import { type Dispatch, useCallback, useMemo } from 'react';

import type { ClientCommand } from '@cortex/protocol';

import { useAgentList } from '~/contexts/agent-list-context';
import { useEnvironmentList } from '~/contexts/environment-list-context';
import type { OpenThreadContextValue } from '~/contexts/open-thread-context';
import { openEnvironments } from '~/lib/environment-list';
import { type OpenThreadAction, type OpenThreadState, hasMessages } from '~/lib/open-thread';

type ChoosingKey = 'chosenAgentId' | 'chosenEnvironmentId' | 'chooseAgent' | 'chooseEnvironment' | 'chooseBranch';

interface ThreadChoice {
  readonly choosing: Pick<OpenThreadContextValue, ChoosingKey>;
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
  const choosing = useMemo(
    () => ({ chosenAgentId, chosenEnvironmentId, chooseAgent, chooseEnvironment, chooseBranch }),
    [chosenAgentId, chosenEnvironmentId, chooseAgent, chooseEnvironment, chooseBranch]
  );
  return { choice, choosing };
}
