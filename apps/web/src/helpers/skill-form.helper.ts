import {
  MAX_SKILL_DESCRIPTION_LENGTH,
  MAX_SKILL_FILES,
  MAX_SKILL_LENGTH,
  MAX_SKILL_NAME_LENGTH,
  type NewSkill,
  type Skill,
  type SkillFile,
  type SkillInvoker,
  type SkillVersion,
  newSkillSchema
} from '@cortex/protocol';

import { t } from '~/i18n/i18n';

/** A skill as the form shows it. */
export interface SkillFieldValues {
  readonly name: string;
  readonly description: string;
  readonly instructions: string;
  readonly files: readonly SkillFile[];
  readonly invocableBy: SkillInvoker;
}

/** Anyone can start a new skill, as most. */
const emptyFields: SkillFieldValues = { name: '', description: '', instructions: '', files: [], invocableBy: 'anyone' };

/** What the form starts from: a skill, or an empty one. */
export function fieldsOf(skill: Skill | undefined): SkillFieldValues {
  if (!skill) {
    return emptyFields;
  }
  const { name, description, instructions, files, invocableBy } = skill;
  return { name, description, instructions, files, invocableBy };
}

/** What a version said, as the changes that put it in the form again: what is the skill's own, and no version's, stays as it is. */
export function fieldsOfVersion({
  description,
  instructions,
  files
}: SkillVersion): Pick<SkillFieldValues, 'description' | 'instructions' | 'files'> {
  return { description, instructions, files };
}

/** Why a skill cannot be saved, by the field that is wrong, and the kind of mistake it has. Zod names the kinds: `too_small` is a field left empty. */
function errorAt(field: keyof NewSkill, mistake: string): string {
  switch (field) {
    case 'name':
      return t('skills.nameError', { limit: MAX_SKILL_NAME_LENGTH });
    case 'description':
      return mistake === 'too_small'
        ? t('skills.descriptionMissing')
        : t('skills.descriptionTooLong', { limit: MAX_SKILL_DESCRIPTION_LENGTH });
    case 'instructions':
      return mistake === 'too_small' ? t('skills.instructionsMissing') : t('skills.instructionsTooLong', { limit: MAX_SKILL_LENGTH });
    case 'files':
      return mistake === 'too_big'
        ? t('skills.tooManyFiles', { limit: MAX_SKILL_FILES })
        : t('skills.filesTooLong', { limit: MAX_SKILL_LENGTH });
    case 'invocableBy':
      return t('skills.invokerError');
  }
}

/** The skill the form describes, or why it is none. */
export function readFields(fields: SkillFieldValues): NewSkill | string {
  const parsed = newSkillSchema.safeParse(fields);
  if (parsed.success) {
    return parsed.data;
  }
  const [issue] = parsed.error.issues;
  const field = newSkillSchema.keyof().safeParse(issue?.path[0]);
  if (!issue || !field.success) {
    return t('skills.otherError');
  }
  const [, fileIndex] = issue.path;
  if (typeof fileIndex === 'number') {
    const path = fields.files[fileIndex]?.path ?? '';
    return path === '' ? t('skills.noPathError', { number: fileIndex + 1 }) : t('skills.pathError', { path });
  }
  // The one about the files' paths is told from the one about their length by what it says.
  // eslint-disable-next-line no-restricted-syntax -- The start of what the protocol says, which nobody is shown.
  const isSharedPath = field.data === 'files' && issue.code === 'custom' && issue.message.startsWith('No two files');
  return isSharedPath ? t('skills.samePathError') : errorAt(field.data, issue.code);
}
