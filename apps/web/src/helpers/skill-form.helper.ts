import {
  MAX_SKILL_DESCRIPTION_LENGTH,
  MAX_SKILL_FILES,
  MAX_SKILL_LENGTH,
  MAX_SKILL_NAME_LENGTH,
  type NewSkill,
  type Skill,
  type SkillFile,
  type SkillVersion,
  newSkillSchema
} from '@cortex/protocol';

/** A skill as the form shows it. */
export interface SkillFieldValues {
  readonly name: string;
  readonly description: string;
  readonly instructions: string;
  readonly files: readonly SkillFile[];
  /** Whether a message can call it, with `/name`. */
  readonly isUserInvocable: boolean;
}

/** A new skill can be called, as most are. */
const emptyFields: SkillFieldValues = { name: '', description: '', instructions: '', files: [], isUserInvocable: true };

/** What the form starts from: a skill, or an empty one. */
export function fieldsOf(skill: Skill | undefined): SkillFieldValues {
  if (!skill) {
    return emptyFields;
  }
  const { name, description, instructions, files, isUserInvocable } = skill;
  return { name, description, instructions, files, isUserInvocable };
}

/** What a version said, as the changes that put it in the form again: what is the skill's own, and no version's, stays as it is. */
export function fieldsOfVersion({
  description,
  instructions,
  files
}: SkillVersion): Pick<SkillFieldValues, 'description' | 'instructions' | 'files'> {
  return { description, instructions, files };
}

const LIMIT = MAX_SKILL_LENGTH.toLocaleString('en');

/** Why a skill is none, by what kind of mistake its field has. Zod names the kinds: `too_small` is a field left empty. */
const FIELD_ERROR: Record<keyof NewSkill, Readonly<Record<string, string>> & { readonly other: string }> = {
  name: {
    other: `Name the skill in lowercase letters, digits and single hyphens, as release-notes, in up to ${String(MAX_SKILL_NAME_LENGTH)} characters.`
  },
  description: {
    too_small: 'Describe what the skill does and when to use it.',
    other: `The description is too long. The limit is ${MAX_SKILL_DESCRIPTION_LENGTH.toLocaleString('en')} characters.`
  },
  instructions: {
    too_small: 'Write what an agent that uses the skill is told.',
    other: `The instructions are too long. The limit is ${LIMIT} characters, with the files.`
  },
  files: {
    too_big: `A skill can have up to ${String(MAX_SKILL_FILES)} files.`,
    other: `The instructions and the files are too long together. The limit is ${LIMIT} characters.`
  },
  isUserInvocable: { other: 'Say whether a message can call the skill.' }
};

const FILE_PATH_ERROR = 'is not a path in the skill: use letters, digits, ".", "_" and "-", with "/" after a folder, as scripts/check.sh.';

/** The skill the form describes, or why it is none. */
export function readFields(fields: SkillFieldValues): NewSkill | string {
  const parsed = newSkillSchema.safeParse(fields);
  if (parsed.success) {
    return parsed.data;
  }
  const [issue] = parsed.error.issues;
  const field = newSkillSchema.keyof().safeParse(issue?.path[0]);
  if (!issue || !field.success) {
    return 'This skill cannot be saved.';
  }
  const [, fileIndex] = issue.path;
  if (typeof fileIndex === 'number') {
    const path = fields.files[fileIndex]?.path ?? '';
    return path === '' ? `Give file ${String(fileIndex + 1)} a path, as scripts/check.sh.` : `"${path}" ${FILE_PATH_ERROR}`;
  }
  // The one about the files' paths says itself what is wrong with them.
  const isOwnWords = field.data === 'files' && issue.code === 'custom' && issue.message.startsWith('No two files');
  return isOwnWords ? `${issue.message}.` : (FIELD_ERROR[field.data][issue.code] ?? FIELD_ERROR[field.data].other);
}
