import type { Agent, Skill } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

/** Which version a skill is at and how many files it has, as `Version 3, 2 files`. */
export function describeSkill({ version, files }: Pick<Skill, 'version' | 'files'>): string {
  const name = t('skills.version', { version });
  return files.length === 0 ? name : `${name}, ${t('common.files', { count: files.length })}`;
}

/** The skills an agent has, of all there are, as they are now. None without an agent. */
export function skillsOfAgent(agent: Pick<Agent, 'skillIds'> | undefined, skills: readonly Skill[]): readonly Skill[] {
  return skills.filter(({ id }) => agent?.skillIds.includes(id) === true);
}
