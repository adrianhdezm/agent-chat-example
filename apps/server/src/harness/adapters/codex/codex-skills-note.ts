import path from 'node:path';

import type { AgentSkill } from '../../harness.interface.ts';
import { SKILLS_TEXT } from './codex.constants.ts';

/**
 * What a Codex thread is told of the skills of its agent, in the folder Codex was given: what a skill is, then the name of each, the
 * description that says when to use it, and its file. Nothing for an agent without skills.
 */
export function codexSkillsNoteOf(skills: readonly AgentSkill[], skillsRoot: string | undefined): string {
  if (skillsRoot === undefined || skills.length === 0) {
    return '';
  }
  const listed = skills.map(({ name, description }) => `- ${name}: ${description} (file: ${path.join(skillsRoot, name, 'SKILL.md')})`);
  return `${SKILLS_TEXT}\n\n${listed.join('\n')}`;
}
