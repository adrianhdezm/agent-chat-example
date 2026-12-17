import { z } from 'zod';

import { gitHubRepositorySchema, repositoryNameSchema } from './github.ts';
import { websitesSchema } from './website.ts';

/** The most characters a setup script may have. */
export const MAX_SCRIPT_LENGTH = 20_000;

/** The most characters an environment's description may have, once trimmed. */
export const MAX_DESCRIPTION_LENGTH = 5000;

/** Names that decide how programs run or who they are. A command would run something else, or as someone else. */
const RESERVED_NAMES = new Set(
  `PATH HOME SHELL USER LOGNAME PWD TMPDIR ENV BASH_ENV ZDOTDIR IFS EDITOR VISUAL PAGER PYTHONPATH PYTHONSTARTUP PYTHONHOME PERL5OPT
  PERL5LIB RUBYOPT RUBYLIB HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY GITHUB_TOKEN`.split(/\s+/)
);
const RESERVED_PREFIX = /^(?:GIT|GH|SSH|LD|DYLD|NODE|NPM|PNPM|ANTHROPIC|OPENAI|CLAUDE|CODEX)_/;

/** How the tokens of common services begin. */
const TOKEN = /^(?:sk-|gh[opsur]_|github_pat_|glpat-|xox[a-z]-|AKIA|ATATT|eyJ|-----BEGIN )/;

/** Something the commands in an environment can read, such as the project the tickets are in. Not a secret: an agent can print it. */
export const environmentVariableSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9_]{0,63}$/, 'A variable is named with capitals, digits and _, as JIRA_PROJECT.')
    .refine((name) => !RESERVED_NAMES.has(name) && !RESERVED_PREFIX.test(name), 'This name is used by programs. Pick another one.'),
  value: z
    .string()
    .trim()
    .min(1, 'Give the variable a value.')
    .max(1000, 'The value is too long. The limit is 1,000 characters.')
    .regex(/^\P{Cc}*$/u, 'A value is a single line.')
    .refine((value) => !TOKEN.test(value), 'This looks like a token. Keep secrets out: an agent can print any variable.'),
  /** What it is, for the agent. */
  description: z.string().trim().max(300, 'The description is too long. The limit is 300 characters.')
});
export type EnvironmentVariable = z.infer<typeof environmentVariableSchema>;

/** What can be set of an environment, besides its repositories. */
const environmentFields = {
  name: z.string().trim().min(1).max(50),
  /** What it is for. The agents in it are told. */
  description: z.string().trim().max(MAX_DESCRIPTION_LENGTH),
  /** Run with Bash in each new working copy, as `npm ci` is. */
  setupScript: z.string().trim().max(MAX_SCRIPT_LENGTH),
  /** What the commands of its agents may reach. The setup script and the agents' own web tools are not held to it. */
  allowedWebsites: websitesSchema,
  variables: z
    .array(environmentVariableSchema)
    .max(50, 'There can be up to 50 variables.')
    .refine((variables) => new Set(variables.map(({ name }) => name)).size === variables.length, 'Two variables have the same name.')
};

/** The repositories an environment is to have, by name or address. */
const repositoryNamesSchema = z
  .array(repositoryNameSchema)
  .max(10, 'There can be up to 10 repositories.')
  .refine((names) => new Set(names.map((name) => name.toLowerCase())).size === names.length, 'A repository is there twice.');

/** The body of `POST /api/environments`. */
export const newEnvironmentSchema = z.strictObject({
  ...environmentFields,
  setupScript: environmentFields.setupScript.default(''),
  allowedWebsites: environmentFields.allowedWebsites.default([]),
  repositories: repositoryNamesSchema.default([]),
  description: environmentFields.description.default(''),
  variables: environmentFields.variables.default([])
});
export type NewEnvironment = z.infer<typeof newEnvironmentSchema>;

/** The body of `PATCH /api/environments/:id`. */
export const environmentChangesSchema = z
  .strictObject({ ...environmentFields, repositories: repositoryNamesSchema, isArchived: z.boolean() })
  .partial();
export type EnvironmentChanges = z.infer<typeof environmentChangesSchema>;

/** A repository of an environment. */
export const environmentRepositorySchema = gitHubRepositorySchema.pick({ fullName: true, mainBranch: true }).extend({
  /** Its folder in a working copy. */
  folder: z.string()
});
export type EnvironmentRepository = z.infer<typeof environmentRepositorySchema>;

/** Whether threads can start in an environment: not while its repositories are being cloned and set up, nor when that failed. */
export const setupStatusSchema = z.enum(['ready', 'setting_up', 'failed']);
export type SetupStatus = z.infer<typeof setupStatusSchema>;

/** A place agents work in, with a folder of its own. */
export const environmentSchema = z.object({
  id: z.uuid(),
  ...environmentFields,
  repositories: z.array(environmentRepositorySchema),
  setupStatus: setupStatusSchema,
  /** Why the setup failed, with the end of what it wrote. */
  setupError: z.string(),
  /** Its folder in the workspace, made from the name it was created with. It never changes: an agent is kept by where it worked. */
  folder: z.string(),
  /** The one a thread is in unless told otherwise, which is always there. */
  isBuiltIn: z.boolean(),
  /** Whether new threads can no longer be in it. Those that are go on. */
  isArchived: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type Environment = z.infer<typeof environmentSchema>;

/** The environment a thread is in. */
export const threadEnvironmentSchema = environmentSchema.pick({ id: true, name: true });
export type ThreadEnvironment = z.infer<typeof threadEnvironmentSchema>;
