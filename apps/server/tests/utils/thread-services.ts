import type { HarnessChoice } from '../../src/models/harness.model.ts';
import type { ThreadDaos } from '../../src/models/thread-runtime.model.ts';
import type { Workspace } from '../../src/models/workspace.model.ts';
import { LiveThreadRegistryService } from '../../src/services/live-thread-registry.service.ts';
import { LiveThreadService } from '../../src/services/live-thread.service.ts';
import { ThreadService } from '../../src/services/thread.service.ts';

/** The services of the threads, built as `server.ts` builds them. */
export function startThreadServices(daos: ThreadDaos, choice: HarnessChoice, workspace: Workspace) {
  const live = new LiveThreadService(daos);
  const registry = new LiveThreadRegistryService(live, { harnesses: choice.harnesses, workspace });
  const threads = new ThreadService(daos, registry, choice, workspace);
  return { live, registry, threads };
}
