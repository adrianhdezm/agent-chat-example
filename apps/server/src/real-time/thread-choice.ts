import type { HarnessId } from '@cortex/protocol';

import type { AgentDao } from '../daos/agent.dao.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { toThreadAgentColumns } from '../helpers/agent-row.helper.ts';
import type { AgentHarness } from '../models/agent.model.ts';

export const HARNESS_NAME: Record<HarnessId, string> = { claude: 'Claude', codex: 'Codex' };

/** What a thread's first message can choose. */
export interface ThreadChoice {
  readonly agentId?: string | undefined;
}

/** What there is to choose from. */
interface Choices {
  readonly agentDao: AgentDao;
  readonly harnesses: ReadonlyMap<HarnessId, AgentHarness>;
}

type ChosenColumns = Partial<ReturnType<typeof toThreadAgentColumns>>;

/**
 * What a thread that nothing has been said in is to keep of the agent chosen, as it is now; or why that cannot be. The one the thread
 * has already stays as it was copied.
 */
export function chooseFor(thread: ThreadRow, { agentId }: ThreadChoice, { agentDao, harnesses }: Choices): ChosenColumns | string {
  if (agentId === undefined || agentId === thread.agentId) {
    return {};
  }
  const agent = agentDao.get({ id: agentId });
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
