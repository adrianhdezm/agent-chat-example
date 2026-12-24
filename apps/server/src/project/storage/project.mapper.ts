import type { Project } from '@cortex/protocol';

import type { ProjectModel } from './project.schema.ts';

/** A project as the protocol has it. */
export function toProject({ id, name, createdAt, updatedAt }: ProjectModel): Project {
  return { id, name, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}
