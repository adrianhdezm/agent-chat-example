import type { HarnessId } from '@cortex/protocol';

import type { AgentDao } from '../daos/agent.dao.ts';
import type { ThreadMessageDao } from '../daos/thread-message.dao.ts';
import type { ThreadSessionDao } from '../daos/thread-session.dao.ts';
import type { ThreadToolCallDao } from '../daos/thread-tool-call.dao.ts';
import type { ThreadTurnDao } from '../daos/thread-turn.dao.ts';
import type { ThreadDao } from '../daos/thread.dao.ts';
import type { DbClient } from '../db/client.ts';
import type { AgentService } from '../services/agent.service.ts';
import type { LiveThreadRegistryService } from '../services/live-thread-registry.service.ts';
import type { Harness, HarnessChoice } from './harness.model.ts';
import type { Workspace } from './workspace.model.ts';

/** The DAOs of the threads, and of the agents they can have, which live threads write through and the HTTP handlers read. */
export interface ThreadDaos {
  readonly agentDao: AgentDao;
  readonly threadDao: ThreadDao;
  readonly threadMessageDao: ThreadMessageDao;
  readonly threadTurnDao: ThreadTurnDao;
  readonly threadToolCallDao: ThreadToolCallDao;
  readonly threadSessionDao: ThreadSessionDao;
}

/** What a thread runs on: the harnesses this server can run, of which it takes that of its agent, and where agents work. */
export interface ThreadRuntime {
  readonly harnesses: ReadonlyMap<HarnessId, Harness>;
  readonly workspace: Workspace;
}

/**
 * What the HTTP handlers and the WebSocket commands use, built once by `server.ts`: the entity services, which are the only way to
 * read or change what is saved, and the harnesses. The database is here for the health probe alone.
 */
export interface AppContext {
  readonly db: DbClient;
  readonly harnesses: HarnessChoice;
  readonly agentService: AgentService;
  readonly liveThreadRegistryService: LiveThreadRegistryService;
}
