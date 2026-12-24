import type { Repository } from '@cortex/protocol';

import type { RepositoryModel } from './repository.schema.ts';

/** A repository as the protocol has it. */
export function toRepository({ id, name, folder, githubName, branch, canPush, status, error, setupCommand }: RepositoryModel): Repository {
  return { id, name, folder, githubName, branch, canPush, status, error, setupCommand };
}
