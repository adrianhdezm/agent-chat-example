import type { EnvironmentRow } from '../db/schemas/environment.schema.ts';
import type { ThreadRow } from '../db/schemas/thread.schema.ts';
import { variablesOf } from '../helpers/environment-row.helper.ts';
import type { Place } from '../models/agent.model.ts';
import type { ThreadRuntime } from '../models/app-context.model.ts';

/** Where the agent of a thread works, with its environment's variables and websites as they are now. Without an environment it has neither. */
export function placeOf(
  { id, workingCopyId, canWrite }: ThreadRow,
  environment: EnvironmentRow | null,
  { workspace, workingCopyRegistry }: ThreadRuntime
): Place {
  const folder = environment?.folder ?? null;
  const files = workingCopyId === null ? workspace.open(folder) : workingCopyRegistry.open(workingCopyId);
  return {
    cwd: canWrite ? files : workspace.openNotes(folder, id),
    files,
    variables: environment ? variablesOf(environment) : {},
    websites: environment?.allowedWebsites ?? []
  };
}
