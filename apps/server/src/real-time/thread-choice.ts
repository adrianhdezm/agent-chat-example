import type { HarnessId } from '@cortex/protocol';

import type { AgentDao } from '../daos/agent.dao.ts';
import type { EnvironmentDao } from '../daos/environment.dao.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { toThreadAgentColumns } from '../helpers/agent-row.helper.ts';
import { toThreadEnvironmentColumns } from '../helpers/environment-row.helper.ts';
import type { AgentHarness } from '../models/agent.model.ts';

export const HARNESS_NAME: Record<HarnessId, string> = { claude: 'Claude', codex: 'Codex' };

/** What a thread's first message can choose. */
export interface ThreadChoice {
  readonly agentId?: string | undefined;
  readonly environmentId?: string | undefined;
  /** A branch that exists, to start on. */
  readonly branch?: string | undefined;
}

/** What there is to choose from. */
interface Choices {
  readonly agentDao: AgentDao;
  readonly environmentDao: EnvironmentDao;
  readonly harnesses: ReadonlyMap<HarnessId, AgentHarness>;
}

type AgentColumns = Partial<ReturnType<typeof toThreadAgentColumns>>;
type EnvironmentColumns = Partial<ReturnType<typeof toThreadEnvironmentColumns>>;
type ChosenColumns = AgentColumns & EnvironmentColumns & { readonly startBranch?: string };

/** The one the thread has already stays as it was copied. */
function chooseAgent(agentId: string, thread: ThreadRow, { agentDao, harnesses }: Choices): AgentColumns | string {
  if (agentId === thread.agentId) {
    return {};
  }
  const agent = agentDao.get({ id: agentId });
  if (!agent) {
    return 'That agent is gone. Pick another one.';
  }
  return harnesses.has(agent.harness) ? toThreadAgentColumns(agent) : `${HARNESS_NAME[agent.harness]} is not set up on this server.`;
}

/** Also the one the thread has already, as it can have changed since. */
function chooseEnvironment(environmentId: string | null, { environmentDao }: Choices): EnvironmentColumns | string {
  if (environmentId === null) {
    return {};
  }
  const environment = environmentDao.get({ id: environmentId });
  if (!environment) {
    return 'That environment is gone. Pick another one.';
  }
  if (environment.archivedAt !== null) {
    return `${environment.name} is archived. Pick another environment.`;
  }
  if (environment.setupStatus === 'setting_up') {
    return `${environment.name} is still being set up.`;
  }
  return environment.setupStatus === 'failed'
    ? `${environment.name} could not be set up. Its page says why.`
    : toThreadEnvironmentColumns(environment);
}

/** Why a thread that was put beside another one cannot choose where it is: it is there already. */
function refuseElsewhere(thread: ThreadRow, { environmentId, branch }: ThreadChoice): string | undefined {
  const isElsewhere = branch !== undefined || (environmentId !== undefined && environmentId !== thread.environmentId);
  return thread.workingCopyId !== null && isElsewhere
    ? 'This thread shares the files of another one. Start a new one to work elsewhere.'
    : undefined;
}

/** What a thread that nothing has been said in is to keep of what was chosen, as it is now; or why that cannot be. */
export function chooseFor(thread: ThreadRow, choice: ThreadChoice, choices: Choices): ChosenColumns | string {
  const refusal = refuseElsewhere(thread, choice);
  if (refusal !== undefined) {
    return refusal;
  }
  const agent = chooseAgent(choice.agentId ?? thread.agentId, thread, choices);
  if (typeof agent === 'string') {
    return agent;
  }
  const environment = chooseEnvironment(choice.environmentId ?? thread.environmentId, choices);
  if (typeof environment === 'string') {
    return environment;
  }
  return { ...agent, ...environment, ...(choice.branch === undefined ? {} : { startBranch: choice.branch }) };
}

/** Why a later message cannot choose: it names something else than the thread has. */
export function refuseOther(thread: ThreadRow, { agentId, environmentId, branch }: ThreadChoice): string | undefined {
  if (agentId !== undefined && agentId !== thread.agentId) {
    return `This thread is with ${thread.agentName}, which cannot change once something has been said in it.`;
  }
  if (environmentId !== undefined && environmentId !== thread.environmentId) {
    return `This thread is in ${thread.environmentName ?? 'the workspace'}, which cannot change once something has been said in it.`;
  }
  return branch !== undefined && branch !== thread.startBranch
    ? 'This thread has its branch already. Ask its agent to change it.'
    : undefined;
}
