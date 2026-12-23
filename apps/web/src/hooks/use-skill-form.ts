import type { Skill } from '@cortex/protocol';

import { type SkillFieldValues, fieldsOf, readFields } from '~/helpers/skill-form.helper';
import { type Form, useForm } from '~/hooks/use-form';
import { useSkillListActions } from '~/state/skill-list/skill-list.context';

/** The form that makes a skill, or changes the one given. */
export function useSkillForm(skill?: Skill): Form<SkillFieldValues> {
  const { save } = useSkillListActions();
  return useForm(fieldsOf(skill), async (fields) => {
    const input = readFields(fields);
    if (typeof input === 'string') {
      return input;
    }
    const result = await save(input, skill?.id);
    return result.ok ? undefined : result.message;
  });
}
