import { type Effort, HARNESS_NAME, MODELS, type ModelId, type SentMessage } from '@cortex/protocol';

import type { AgentService } from '../../agent/agent.service.ts';
import type { HarnessService } from '../../harness/harness.service.ts';
import { toThreadAgentInput } from '../storage/thread.mapper.ts';
import type { ThreadAgentInput, ThreadModel } from '../storage/thread.schema.ts';

/** What a message can choose for its thread: the agent, with the first one, and the model and its effort, with any. */
export interface ThreadChoice {
  readonly agentId?: string | undefined;
  readonly model?: ModelId | undefined;
  readonly effort?: Effort | undefined;
}

/** What a `send` gives: the message with its files, what it chooses, and the message of the user's it takes the place of, when it does. */
export type Sent = Omit<SentMessage, 'files'> &
  ThreadChoice & { readonly fileIds?: readonly string[] | undefined; readonly rewindTo?: string | undefined };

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

/**
 * What a thread is to keep of the model a message names, when it is another than the thread has; or why that cannot be. Any message
 * can name one of the thread's harness: its agent goes on with what was said.
 */
export function modelFor(
  { harness, model: current }: Pick<ThreadModel, 'harness' | 'model'>,
  { model }: ThreadChoice
): Pick<ThreadAgentInput, 'model'> | string {
  if (model === undefined || model === current) {
    return {};
  }
  // Not `isModelOf`: with every harness it could be, the guard leaves no model to name in the refusal.
  const models: readonly string[] = MODELS[harness];
  return models.includes(model) ? { model } : `${model} is not a model of ${HARNESS_NAME[harness]}. Pick one of its own.`;
}

/**
 * What a thread is to keep of the effort a message names, when it is another than the thread asks for. Any of them is kept, also for
 * a model that takes none: what a model works with is `effortOn`'s to say.
 */
export function effortFor({ effort: current }: Pick<ThreadModel, 'effort'>, { effort }: ThreadChoice): Pick<ThreadAgentInput, 'effort'> {
  return effort === undefined || effort === current ? {} : { effort };
}
