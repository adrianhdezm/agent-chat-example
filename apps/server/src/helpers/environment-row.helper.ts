import type { Environment } from '@cortex/protocol';

import type { EnvironmentRow } from '../db/schemas/environment.schema.ts';

export function toEnvironment(row: EnvironmentRow): Environment {
  const { id, name, folder, description, variables, allowedWebsites, isBuiltIn, archivedAt, createdAt, updatedAt } = row;
  return {
    id,
    name,
    folder,
    description,
    variables,
    allowedWebsites,
    isBuiltIn,
    isArchived: archivedAt !== null,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString()
  };
}

/** The variables of an environment, as commands get them. */
export function variablesOf({ variables }: EnvironmentRow): Record<string, string> {
  return Object.fromEntries(variables.map(({ name, value }) => [name, value]));
}

/** What the agents in an environment are told of it, after their own instructions; empty when it says nothing of itself. */
function textOf({ name, description, variables }: EnvironmentRow): string {
  const listed = variables.map((variable) => `- ${variable.name}${variable.description === '' ? '' : `: ${variable.description}`}`);
  const parts = [
    ...(description === '' ? [] : [description]),
    ...(listed.length === 0 ? [] : [`Variables your commands have:\n${listed.join('\n')}`])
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
