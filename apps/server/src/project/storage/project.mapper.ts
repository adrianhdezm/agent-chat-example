import type { Project } from '@cortex/protocol';

import type { ProjectModel } from './project.schema.ts';
import { toRepository } from './repository.mapper.ts';
import type { RepositoryModel } from './repository.schema.ts';

/** A project as the protocol has it, with its repositories. */
export function toProject({ id, name, createdAt, updatedAt }: ProjectModel, repositories: readonly RepositoryModel[]): Project {
  return {
    id,
    name,
    repositories: repositories.map(toRepository),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString()
  };
}
