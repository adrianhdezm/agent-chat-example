import type { AgentService } from '../agent/agent.service.ts';
import type { HarnessChoice } from '../harness/harness.ts';
import type { ThreadRegistry } from '../thread/thread-registry.actor.ts';
import type { ThreadService } from '../thread/thread.service.ts';
import type { DbClient } from './database/client.ts';
import type { Connections } from './socket/connections.ts';

/**
 * What the HTTP handlers and the WebSocket commands use, built once by `server.ts`. Routes read and change agents and threads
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
