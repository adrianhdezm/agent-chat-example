import type { Environment } from '@cortex/protocol';

import type { EnvironmentRow } from '../db/schemas/environment.schema.ts';

export function toEnvironment({ id, name, folder, isBuiltIn, createdAt, updatedAt }: EnvironmentRow): Environment {
  return { id, name, folder, isBuiltIn, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

/** What a thread keeps of the environment it is in. */
export function toThreadEnvironmentColumns({ id, name }: EnvironmentRow) {
  return { environmentId: id, environmentName: name };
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
