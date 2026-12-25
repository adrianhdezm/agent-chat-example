import type { ThreadSkill } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

/** Whether what a thread is told of a skill, and what the skill says, are the same: a change to what it says is another version. */
function isSameSkill(one: ThreadSkill, other: ThreadSkill): boolean {
  return (
    one.version === other.version &&
    one.name === other.name &&
    one.description === other.description &&
    one.invocableBy === other.invocableBy
  );
}

/**
 * How the skills an agent has by now differ from those a thread took of it, as `docs added, release-notes updated`. None when they
 * do not.
 */
export function describeSkillChanges(taken: readonly ThreadSkill[], current: readonly ThreadSkill[]): string | null {
  const added = current.filter(({ id }) => !taken.some((skill) => skill.id === id));
  const removed = taken.filter(({ id }) => !current.some((skill) => skill.id === id));
  const updated = current.filter((skill) => taken.some((had) => had.id === skill.id && !isSameSkill(had, skill)));
  const changes = [
    ...added.map(({ name }) => t('skills.added', { name })),
    ...updated.map(({ name }) => t('skills.updated', { name })),
    ...removed.map(({ name }) => t('skills.removed', { name }))
  ];
  return changes.length === 0 ? null : changes.join(', ');
}
