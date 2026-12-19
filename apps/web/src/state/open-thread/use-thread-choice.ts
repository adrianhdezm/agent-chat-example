import { type Dispatch, useCallback, useMemo } from 'react';

import type { ClientCommand } from '@cortex/protocol';

import { useAgentList } from '~/state/agent-list/agent-list.context';
import type { OpenThreadAction, OpenThreadState } from '~/state/open-thread/open-thread.reducer';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';

interface ThreadChoice {
  /** The agent that is picked, while there is still such an agent. */
  readonly chosenAgentId: string | null;
  /** The same function for as long as the provider is there. */
  readonly chooseAgent: (agentId: string) => void;
  /** What goes with the first message. The server refuses another agent after, so nothing goes with those. */
  readonly choice: Pick<Extract<ClientCommand, { type: 'send' }>, 'agentId'>;
}

/** What was picked for the open thread. An agent that was deleted since is picked no longer. */
export function useThreadChoice(state: OpenThreadState, dispatch: Dispatch<OpenThreadAction>): ThreadChoice {
  const { agents } = useAgentList();
  const chosenAgentId = agents.find(({ id }) => id === state.chosenAgentId)?.id ?? null;
  const isOver = hasMessages(state);

  const choice = useMemo(() => (isOver ? {} : { agentId: chosenAgentId ?? undefined }), [isOver, chosenAgentId]);
  const chooseAgent = useCallback(
    (agentId: string) => {
      dispatch({ type: 'agent_chosen', agentId });
    },
    [dispatch]
  );
  return { chosenAgentId, chooseAgent, choice };
}
