import { HARNESS_NAME, type HarnessId } from '@cortex/protocol';

import type { AgentService } from '../agent/agent.service.ts';
import type { Harness } from '../harness/harness.ts';
import type { ThreadRow } from './storage/thread.schema.ts';
import { toThreadAgentColumns } from './thread-row.ts';

/** What a thread's first message can choose. */
export interface ThreadChoice {
  readonly agentId?: string | undefined;
}

/** What comes with a message: the agent it chooses, and the client's id for the `send` that said it. */
export interface SendOptions extends ThreadChoice {
  readonly commandId?: string | undefined;
}

/** What there is to choose from. */
interface Choices {
  readonly agents: AgentService;
  readonly harnesses: ReadonlyMap<HarnessId, Harness>;
}

type ChosenColumns = Partial<ReturnType<typeof toThreadAgentColumns>>;

/**
 * What a thread that nothing has been said in is to keep of the agent chosen, as it is now; or why that cannot be. The one the thread
 * has already stays as it was copied.
 */
export function chooseFor(thread: ThreadRow, { agentId }: ThreadChoice, { agents, harnesses }: Choices): ChosenColumns | string {
  if (agentId === undefined || agentId === thread.agentId) {
    return {};
  }
  const agent = agents.find(agentId);
  if (!agent) {
    return 'That agent is gone. Pick another one.';
  }
  return harnesses.has(agent.harness) ? toThreadAgentColumns(agent) : `${HARNESS_NAME[agent.harness]} is not set up on this server.`;
}

/** Why a later message cannot choose: it names another agent than the thread has. */
export function refuseOther(thread: ThreadRow, { agentId }: ThreadChoice): string | undefined {
  return agentId !== undefined && agentId !== thread.agentId
    ? `This thread is with ${thread.agentName}, which cannot change once something has been said in it.`
    : undefined;
}
