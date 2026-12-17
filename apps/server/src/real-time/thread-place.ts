import type { EnvironmentRow } from '../db/schemas/environment.schema.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { variablesOf } from '../helpers/environment-row.helper.ts';
import type { Place } from '../models/agent.model.ts';
import type { ThreadRuntime } from '../models/app-context.model.ts';

/** Where the agent of a thread works, with its environment's variables and websites as they are now. Without an environment it has neither. */
export function placeOf(
  { workingCopyId }: ThreadRow,
  environment: EnvironmentRow | null,
  { workspace, workingCopyRegistry }: ThreadRuntime
): Place {
  return {
    cwd: workingCopyId === null ? workspace.openShared(environment?.folder ?? null) : workingCopyRegistry.open(workingCopyId),
    variables: environment ? variablesOf(environment) : {},
    websites: environment?.allowedWebsites ?? []
  };
}
