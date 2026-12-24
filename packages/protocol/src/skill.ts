import { z } from 'zod';

/** The most characters a skill's instructions and the contents of its files may have together. */
export const MAX_SKILL_LENGTH = 60_000;
/** The most files a skill may have beside its instructions. */
export const MAX_SKILL_FILES = 20;
export const MAX_SKILL_NAME_LENGTH = 64;
export const MAX_SKILL_DESCRIPTION_LENGTH = 1024;

/**
 * A skill's name, as the Agent Skills specification has it (https://agentskills.io/specification): lowercase letters, digits and
 * single hyphens, none of them at either end. It is also what calls the skill in a message, after a `/`.
 */
export const skillNameSchema = z
  .string()
  .trim()
  .max(MAX_SKILL_NAME_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** What a part of a file's path is made of: it starts with a letter, a digit or `_`, so it is neither hidden nor `..`. */
const FILE_PATH = /^[A-Za-z0-9_][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)*$/;

/** A text file beside a skill's instructions, as a script or a reference, by its path in the skill's folder. */
export const skillFileSchema = z.strictObject({
  /** From the skill's folder, with `/` between its parts, as `scripts/check.sh`. `SKILL.md` is the skill's own. */
  path: z
    .string()
    .max(200)
    .regex(FILE_PATH)
    .refine((path) => path.toLowerCase() !== 'skill.md'),
  content: z.string()
});
export type SkillFile = z.infer<typeof skillFileSchema>;

/** How much of `MAX_SKILL_LENGTH` a skill takes. */
export function skillLength({ instructions, files }: { readonly instructions: string; readonly files: readonly SkillFile[] }): number {
  return files.reduce((length, { content }) => length + content.length, instructions.length);
}

/**
 * The files of a skill. No two share a path, in any case, as a folder on a Mac would hold only one of them, and none is at once a
 * file and the folder of another.
 */
const skillFilesSchema = z
  .array(skillFileSchema)
  .max(MAX_SKILL_FILES)
  .refine(
    (files) => {
      const paths = files.map(({ path }) => path.toLowerCase());
      return paths.every((path, index) => paths.every((other, at) => at === index || (other !== path && !other.startsWith(`${path}/`))));
    },
    { error: 'No two files can share a path, and none can be the folder of another' }
  );

/**
 * Who can start a skill: the agent, when a task fits its description, and the user, with `/name` in a message, are `anyone`. One that
 * is the `agent`'s alone no message can call, and one that is the `user`'s alone the agent is not told of until a message calls it,
 * as for what is only to be done when it is asked for.
 */
export const skillInvokerSchema = z.enum(['anyone', 'user', 'agent']);
export type SkillInvoker = z.infer<typeof skillInvokerSchema>;

const skillFieldsSchema = z.strictObject({
  name: skillNameSchema,
  /** What the skill does and when to use it: an agent reads this of every skill it has, and the rest once it uses one. */
  description: z.string().trim().min(1).max(MAX_SKILL_DESCRIPTION_LENGTH),
  /** What an agent that uses the skill is told, in markdown: the body of its `SKILL.md`. */
  instructions: z.string().trim().min(1).max(MAX_SKILL_LENGTH),
  files: skillFilesSchema,
  invocableBy: skillInvokerSchema
});

/** The body of `POST /api/skills`. */
export const newSkillSchema = skillFieldsSchema.refine((skill) => skillLength(skill) <= MAX_SKILL_LENGTH, {
  path: ['files'],
  error: 'The instructions and the files are too long together'
});
export type NewSkill = z.infer<typeof newSkillSchema>;

/** The body of `PATCH /api/skills/:id`: what changes. Whether it is too long can depend on what is saved. */
export const skillChangesSchema = skillFieldsSchema.partial();
export type SkillChanges = z.infer<typeof skillChangesSchema>;

/** A version's number: 1 for the first, and one more with each. */
const versionNumberSchema = z.int().positive();

/**
 * Something an agent can be taught: instructions it reads when a task calls for them, or when a message calls the skill by name.
 * What it says is that of its latest version.
 */
export const skillSchema = z.object({
  id: z.uuid(),
  ...skillFieldsSchema.shape,
  /** The number of its latest version, whose description, instructions and files these are. */
  version: versionNumberSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type Skill = z.infer<typeof skillSchema>;

/** What a skill said at one time. A version never changes: a change to the skill is a new one. */
export const skillVersionSchema = z.object({
  version: versionNumberSchema,
  ...skillFieldsSchema.pick({ description: true, instructions: true, files: true }).shape,
  createdAt: z.iso.datetime()
});
export type SkillVersion = z.infer<typeof skillVersionSchema>;
