import { type Dispatch, useCallback, useMemo } from 'react';

import { type ClientCommand, type ModelId, isModelOf } from '@cortex/protocol';

import { useAgentList } from '~/state/agent-list/agent-list.context';
import type { OpenThreadAction, OpenThreadState } from '~/state/open-thread/open-thread.reducer';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';
import { useThreadList } from '~/state/thread-list/thread-list.context';

interface ThreadChoice {
  /** The agent that is picked, while there is still such an agent. */
  readonly chosenAgentId: string | null;
  /** The model that is picked, while it is one of what the thread will run on. */
  readonly chosenModel: ModelId | null;
  /** The same function for as long as the provider is there. */
  readonly chooseAgent: (agentId: string) => void;
  /** With none, takes the pick back. */
  readonly chooseModel: (model: ModelId | null) => void;
  /**
   * What goes with a message. The agent only with the first: the server refuses another after. The model with any, which has the
   * thread go on with it.
   */
  readonly choice: Pick<Extract<ClientCommand, { type: 'send' }>, 'agentId' | 'model'>;
}

/**
 * What was picked for the open thread. An agent that was deleted since is picked no longer, and neither is a model of another harness
 * than the thread will run on: the one of the agent picked until the first message, and the thread's own from then on.
 */
export function useThreadChoice(state: OpenThreadState, dispatch: Dispatch<OpenThreadAction>): ThreadChoice {
  const { agents } = useAgentList();
  const { threads } = useThreadList();
  const isOver = hasMessages(state);
  const chosenAgent = agents.find(({ id }) => id === state.chosenAgentId);
  const chosenAgentId = chosenAgent?.id ?? null;
  const harness = (isOver ? undefined : chosenAgent?.harness) ?? threads.find(({ id }) => id === state.threadId)?.agent.harness;
  const chosenModel =
    state.chosenModel !== null && harness !== undefined && isModelOf(harness, state.chosenModel) ? state.chosenModel : null;

  const choice = useMemo(
    () => ({ ...(isOver ? {} : { agentId: chosenAgentId ?? undefined }), model: chosenModel ?? undefined }),
    [isOver, chosenAgentId, chosenModel]
  );
  const chooseAgent = useCallback(
    (agentId: string) => {
      dispatch({ type: 'agent_chosen', agentId });
    },
    [dispatch]
  );
  const chooseModel = useCallback(
    (model: ModelId | null) => {
      dispatch({ type: 'model_chosen', model });
    },
    [dispatch]
  );
  return { chosenAgentId, chosenModel, chooseAgent, chooseModel, choice };
}
