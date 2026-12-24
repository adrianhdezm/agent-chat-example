import { effortSchema, isModelOf } from '@cortex/protocol';

import type { AgentProfile } from '../../harness/harness.interface.ts';
import { toThreadSkill } from '../storage/thread-skill.mapper.ts';
import type { ThreadSkillModel } from '../storage/thread-skill.schema.ts';
import type { ThreadModel } from '../storage/thread.schema.ts';
import { AGENT_INSTRUCTIONS, NETWORK_TEXT, REPOSITORIES_TEXT } from '../thread.constants.ts';

/** What a thread has besides its row that its agent is given: the skills it took, and the names of the repositories in its folder. */
export interface ThreadEquipment {
  readonly skills: readonly ThreadSkillModel[];
  readonly repositories: readonly string[];
}

/**
 * The agent of a thread for its harness: told what it is, what its commands cannot reach and which repositories it works on, and with
 * the skills the thread took.
 * A thread goes on with the default once its model is no longer one of the harness's, and with the model's own effort once its
 * effort is none there is.
 */
export function toAgentProfile(
  { harness, model, effort, instructions }: ThreadModel,
  { skills, repositories }: ThreadEquipment
): AgentProfile {
  const folders = repositories.map((name) => `- ${name}/`).join('\n');
  const told = [
    instructions || AGENT_INSTRUCTIONS,
    NETWORK_TEXT,
    ...(repositories.length === 0 ? [] : [`You work on these git repositories, in your folder:\n${folders}\n${REPOSITORIES_TEXT}`])
  ];
  return {
    model: model !== null && isModelOf(harness, model) ? model : null,
    effort: effortSchema.safeParse(effort).data ?? null,
    instructions: told.join('\n\n'),
    skills: skills.map(toThreadSkill)
  };
}
