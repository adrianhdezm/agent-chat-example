import path from 'node:path';

import type { AgentSkill } from '../../harness.interface.ts';
import { SKILLS_TEXT } from './codex.constants.ts';

/**
 * What a Codex thread is told of the skills of its agent, in the folder Codex was given: what a skill is, then the name of each, the
 * description that says when to use it, its version and its file. With the version, a skill whose instructions alone have changed
 * makes another note, which the thread is told. Each is on one line, whatever its description has in it, so that none reads as
 * two. It leaves out those that are the user's alone: a message that calls one brings what it says. Nothing for an agent without
 * any other.
 */
export function codexSkillsNoteOf(skills: readonly AgentSkill[], skillsRoot: string | undefined): string {
  const told = skills.filter(({ invocableBy }) => invocableBy !== 'user');
  if (skillsRoot === undefined || told.length === 0) {
    return '';
  }
  const listed = told.map(
    ({ name, description, version }) =>
      `- ${name}: ${description.replaceAll(/\s+/g, ' ')} (version ${String(version)}, file: ${path.join(skillsRoot, name, 'SKILL.md')})`
  );
  return `${SKILLS_TEXT}\n\n${listed.join('\n')}`;
}
