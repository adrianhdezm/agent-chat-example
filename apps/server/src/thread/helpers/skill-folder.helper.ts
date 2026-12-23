import type { SkillFile } from '@cortex/protocol';

import type { ThreadSkillModel } from '../storage/thread-skill.schema.ts';

/**
 * A skill's `SKILL.md`, as the Agent Skills specification has it: its name and description in YAML at the top, then the
 * instructions. The description is written as JSON, which is a string of YAML too, whatever it has in it. One that no message can
 * call says so as Claude reads it, `user-invocable`, which is no field of the specification: it is left out of any other.
 */
export function toSkillMarkdown(skill: Pick<ThreadSkillModel, 'name' | 'description' | 'instructions' | 'isUserInvocable'>): string {
  const { name, description, instructions, isUserInvocable } = skill;
  const fields = [`name: ${name}`, `description: ${JSON.stringify(description)}`, ...(isUserInvocable ? [] : ['user-invocable: false'])];
  return `---\n${fields.join('\n')}\n---\n\n${instructions}\n`;
}

/**
 * The files of a folder that holds the skills, as both harnesses read one: each skill in `skills/<name>/`, with its `SKILL.md` and
 * its own files beside it, by their paths from the folder.
 */
export function toSkillFolder(skills: readonly ThreadSkillModel[]): SkillFile[] {
  return skills.flatMap((skill) => [
    { path: `skills/${skill.name}/SKILL.md`, content: toSkillMarkdown(skill) },
    ...skill.files.map(({ path, content }) => ({ path: `skills/${skill.name}/${path}`, content }))
  ]);
}
