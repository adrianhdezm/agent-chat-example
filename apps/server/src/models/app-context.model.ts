import type { ThreadRegistry } from '../actors/thread-registry.actor.ts';
import type { DbClient } from '../db/client.ts';
import type { Connections } from '../helpers/connections.helper.ts';
import type { AgentService } from '../services/agent.service.ts';
import type { ThreadService } from '../services/thread.service.ts';
import type { HarnessChoice } from './harness.model.ts';

/**
 * What the HTTP handlers and the WebSocket commands use, built once by `server.ts`. Controllers read and change agents and threads
 * through their entity services; commands send live threads their events through the registry. The database is here for the health
 * probe alone.
 */
export interface AppContext {
  readonly db: DbClient;
  readonly harnesses: HarnessChoice;
  readonly agentService: AgentService;
  readonly threadService: ThreadService;
  readonly threadRegistry: ThreadRegistry;
  /** The clients on the WebSocket, by id, which the thread machines tell through. */
  readonly connections: Connections;
}
