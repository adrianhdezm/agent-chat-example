import type { HarnessId } from '@cortex/protocol';

import { useAgentList } from '~/state/agent-list/agent-list.context';
import { lacksSetup } from '~/state/agent-list/agent-list.selectors';
import { useOpenThread } from '~/state/open-thread/open-thread.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

/** The harness the open thread's next message would run on, when that is not set up; `null` when nothing is in the way. */
export function useMissingHarness(): HarnessId | null {
  const { threads } = useThreadList();
  const { agents, harnesses } = useAgentList();
  const { threadId, chosenAgentId } = useOpenThread();
  // Picked no longer once the thread has begun.
  const agent = agents.find(({ id }) => id === chosenAgentId) ?? threads.find(({ id }) => id === threadId)?.agent;
  return agent !== undefined && lacksSetup(agent.harness, harnesses) ? agent.harness : null;
}
