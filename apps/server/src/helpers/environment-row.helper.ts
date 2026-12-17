import type { Environment, EnvironmentRepository } from '@cortex/protocol';

import type { EnvironmentRow } from '../db/schemas/environment.schema.ts';

export function toEnvironment({ archivedAt, createdAt, updatedAt, ...row }: EnvironmentRow): Environment {
  return { ...row, isArchived: archivedAt !== null, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

/** How to work with the repositories. Pushing with `-u` would write in git's settings, which Claude's sandbox keeps from it. */
const GITHUB_GUIDE = `For GitHub, use \`gh\`:
- If you are on the main branch, make a branch before you commit.
- Push only your own branch, with \`git push origin HEAD\`, and never force.
- Open a pull request with \`gh pr create --head <branch>\`, and a title and a body.
- Merge, or change another branch than yours, only when asked.

Other agents can work in the same files, one after the other. Do not change to another branch unless asked: it would change theirs too.`;

function repositoriesText(repositories: readonly EnvironmentRepository[]): string {
  const listed = repositories.map(({ fullName, folder, mainBranch }) => `- ${folder}, of ${fullName}, whose main branch is ${mainBranch}`);
  return `Repositories, each in a folder of its own:\n${listed.join('\n')}`;
}

/** The variables of an environment, as commands get them. */
export function variablesOf({ variables }: EnvironmentRow): Record<string, string> {
  return Object.fromEntries(variables.map(({ name, value }) => [name, value]));
}

/** What the agents in an environment are told of it, after their own instructions; empty when it says nothing of itself. */
function textOf({ name, description, variables, repositories }: EnvironmentRow): string {
  const listed = variables.map((variable) => `- ${variable.name}${variable.description === '' ? '' : `: ${variable.description}`}`);
  const parts = [
    ...(description === '' ? [] : [description]),
    ...(repositories.length === 0 ? [] : [repositoriesText(repositories)]),
    ...(listed.length === 0 ? [] : [`Variables your commands have:\n${listed.join('\n')}`]),
    ...(repositories.length === 0 ? [] : [GITHUB_GUIDE])
  ];
  return parts.length === 0 ? '' : [`You work in the environment "${name}".`, ...parts].join('\n\n');
}

/** What a thread keeps of the environment it is in, from when it begins. */
export function toThreadEnvironmentColumns(row: EnvironmentRow) {
  return { environmentId: row.id, environmentName: row.name, environmentText: textOf(row) };
}

/** A folder's name for an environment, as `node-24` for "Node 24"; empty when the name has no letter or digit of the alphabet. */
export function folderFrom(name: string): string {
  return name
    .normalize('NFKD')
    .replaceAll(/\p{Mark}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '');
}
