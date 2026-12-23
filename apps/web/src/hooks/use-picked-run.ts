import { type HarnessId, effortOn } from '@cortex/protocol';

import type { Run } from '~/helpers/run.helper';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { defaultModelOf } from '~/state/agent-list/agent-list.selectors';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { hasMessages } from '~/state/open-thread/open-thread.selectors';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** What the open thread's next message will run with, as the pickers show it, and the harness whose models it can be. */
export interface PickedRun extends Run {
  readonly harness: HarnessId;
}

/**
 * What is picked for the open thread's next message: the model, and the effort it works with. Until the first message, the agent that
 * is picked says which models there are, and which model and effort it starts on; from then on the thread does. None before the
 * server said.
 */
export function usePickedRun(): PickedRun | null {
  const { threads } = useThreadList();
  const { agents, harnesses } = useAgentList();
  const openThread = useOpenThread();
  const thread = threads.find(({ id }) => id === openThread.threadId);
  if (!thread) {
    return null;
  }
  const picked = hasMessages(openThread) ? undefined : agents.find(({ id }) => id === openThread.chosenAgentId);
  const harness = picked?.harness ?? thread.agent.harness;
  const ownModel = picked ? (picked.model ?? defaultModelOf(picked.harness, harnesses)) : thread.model;
  const model = openThread.chosenModel ?? ownModel;
  if (model === undefined) {
    return null;
  }
  // An effort that was picked stays when the model changes; one that never was follows each model's own.
  const asked = openThread.chosenEffort ?? (picked ? picked.effort : thread.effort);
  return { harness, model, effort: effortOn(model, asked) };
}
