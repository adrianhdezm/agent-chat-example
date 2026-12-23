import type { Skill } from '@cortex/protocol';

import type { CreateThreadSkillInput } from './thread-skill.schema.ts';

/** What a thread keeps of a skill its agent has, as the skill is by then. */
export function toThreadSkillInput({
  id,
  version,
  name,
  isUserInvocable,
  description,
  instructions,
  files
}: Skill): CreateThreadSkillInput {
  return { skillId: id, version, name, isUserInvocable, description, instructions, files };
}
