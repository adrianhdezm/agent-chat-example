import type { SkillFile, SkillInvoker } from '@cortex/protocol';

import type { ThreadSkillModel } from '../storage/thread-skill.schema.ts';

/** What a `SKILL.md` says of who can start the skill, as Claude reads it: fields the specification has not. */
const INVOKER_FIELDS: Record<SkillInvoker, readonly string[]> = {
  anyone: [],
  user: ['disable-model-invocation: true'],
  agent: ['user-invocable: false']
};

/**
 * A skill's `SKILL.md`, as the Agent Skills specification has it: its name and description in YAML at the top, then the
 * instructions. The description is written as JSON, which is a string of YAML too, whatever it has in it. One that not
 * anyone can start says so as Claude reads it.
 */
export function toSkillMarkdown(skill: Pick<ThreadSkillModel, 'name' | 'description' | 'instructions' | 'invocableBy'>): string {
  const { name, description, instructions, invocableBy } = skill;
  const fields = [`name: ${name}`, `description: ${JSON.stringify(description)}`, ...INVOKER_FIELDS[invocableBy]];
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
