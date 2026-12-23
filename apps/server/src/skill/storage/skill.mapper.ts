import type { Skill, SkillVersion } from '@cortex/protocol';

import type { SkillVersionModel } from './skill-version.schema.ts';
import type { SkillModel } from './skill.schema.ts';

/** A skill as the protocol has it: itself, and what its latest version says. */
export function toSkill({ id, name, isUserInvocable, createdAt, updatedAt }: SkillModel, latest: SkillVersionModel): Skill {
  const { version, description, instructions, files } = latest;
  const said = { description, instructions, files, version };
  return { id, name, ...said, isUserInvocable, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

/** A version of a skill as the protocol has it. */
export function toSkillVersion({ version, description, instructions, files, createdAt }: SkillVersionModel): SkillVersion {
  return { version, description, instructions, files, createdAt: createdAt.toISOString() };
}
