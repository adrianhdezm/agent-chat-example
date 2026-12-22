import { HARNESS_NAME } from '@cortex/protocol';

import type { AgentService } from '../../agent/agent.service.ts';
import type { HarnessService } from '../../harness/harness.service.ts';
import { toThreadAgentInput } from '../storage/thread.mapper.ts';
import type { ThreadAgentInput, ThreadModel } from '../storage/thread.schema.ts';

/** What a thread's first message can choose. */
export interface ThreadChoice {
  readonly agentId?: string | undefined;
}

/** What there is to choose from. */
interface Choices {
  readonly agents: AgentService;
  readonly harnesses: HarnessService;
}

/**
 * What a thread that nothing has been said in is to keep of the agent chosen, as it is now; or why that cannot be. The one the thread
 * has already stays as it was copied.
 */
export function chooseFor(
  thread: ThreadModel,
  { agentId }: ThreadChoice,
  { agents, harnesses }: Choices
): Partial<ThreadAgentInput> | string {
  if (agentId === undefined || agentId === thread.agentId) {
    return {};
  }
  const agent = agents.find(agentId);
  if (!agent) {
    return 'That agent is gone. Pick another one.';
  }
  return harnesses.has(agent.harness) ? toThreadAgentInput(agent) : `${HARNESS_NAME[agent.harness]} is not set up on this server.`;
}

/** Why a later message cannot choose: it names another agent than the thread has. */
export function refuseOther(thread: ThreadModel, { agentId }: ThreadChoice): string | undefined {
  return agentId !== undefined && agentId !== thread.agentId
    ? `This thread is with ${thread.agentName}, which cannot change once something has been said in it.`
    : undefined;
}
