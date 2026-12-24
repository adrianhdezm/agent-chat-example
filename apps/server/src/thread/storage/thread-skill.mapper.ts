import type { Skill, ThreadSkill } from '@cortex/protocol';

import type { CreateThreadSkillInput, ThreadSkillSummary } from './thread-skill.schema.ts';

/** What a thread keeps of a skill its agent has, as the skill is by then. */
export function toThreadSkillInput({ id, version, name, invocableBy, description, instructions, files }: Skill): CreateThreadSkillInput {
  return { skillId: id, version, name, invocableBy, description, instructions, files };
}

/** A skill of a thread as the protocol has it, which is also what its agent is told of it: named by the skill it was copied from. */
export function toThreadSkill({ skillId, version, name, description, invocableBy }: ThreadSkillSummary): ThreadSkill {
  return { id: skillId, version, name, description, invocableBy };
}
