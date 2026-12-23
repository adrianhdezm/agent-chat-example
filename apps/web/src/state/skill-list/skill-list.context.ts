import type { NewSkill, Skill } from '@cortex/protocol';

import type { ActionResult } from '~/lib/action-result';
import { createStateContext } from '~/state/create-state-context';
import type { SkillListState } from '~/state/skill-list/skill-list.reducer';

/**
 * What changes the skills. The same functions for as long as the provider is there. Each says how it ended; the provider has shown
 * why it failed, but for `refresh`, whose list says it, and `save`, whose form does.
 */
export interface SkillListActions {
  readonly refresh: () => Promise<ActionResult>;
  /** Creates a skill, or changes the one with the id, which adds a version when what it says changes. */
  readonly save: (input: NewSkill, skillId?: string) => Promise<ActionResult<Skill>>;
  readonly remove: (skillId: string) => Promise<ActionResult>;
}

/** The skills, from the nearest `SkillListProvider`. */
export const [SkillListContext, useSkillList] = createStateContext<SkillListState>('useSkillList', 'SkillListProvider');

/** What changes them, from the same provider. */
export const [SkillListActionsContext, useSkillListActions] = createStateContext<SkillListActions>(
  'useSkillListActions',
  'SkillListProvider'
);
