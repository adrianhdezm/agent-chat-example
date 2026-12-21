import type { DbClient } from '../db/client.ts';
import type { AgentService } from '../services/agent.service.ts';
import type { LiveThreadRegistryService } from '../services/live-thread-registry.service.ts';
import type { ThreadService } from '../services/thread.service.ts';
import type { HarnessChoice } from './harness.model.ts';

/**
 * What the HTTP handlers and the WebSocket commands use, built once by `server.ts`. Controllers read and change agents and threads
 * through their entity services; commands open live threads through the registry. The database is here for the health probe alone.
 */
export interface AppContext {
  readonly db: DbClient;
  readonly harnesses: HarnessChoice;
  readonly agentService: AgentService;
  readonly threadService: ThreadService;
  readonly liveThreadRegistryService: LiveThreadRegistryService;
}
