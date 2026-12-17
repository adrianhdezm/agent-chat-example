import type { HarnessId } from '@cortex/protocol';

import type { AgentDao } from '../daos/agent.dao.ts';
import type { EnvironmentDao } from '../daos/environment.dao.ts';
import type { ThreadMessageDao } from '../daos/thread-message.dao.ts';
import type { ThreadSessionDao } from '../daos/thread-session.dao.ts';
import type { ThreadToolCallDao } from '../daos/thread-tool-call.dao.ts';
import type { ThreadTurnDao } from '../daos/thread-turn.dao.ts';
import type { ThreadDao } from '../daos/thread.dao.ts';
import type { WorkingCopyDao } from '../daos/working-copy.dao.ts';
import type { DbClient } from '../db/client.ts';
import type { AgentRegistry } from '../real-time/agent-registry.ts';
import type { EnvironmentRegistry } from '../real-time/environment-registry.ts';
import type { LiveThreadRegistry } from '../real-time/live-thread-registry.ts';
import type { WorkingCopyRegistry } from '../real-time/working-copy-registry.ts';
import type { AgentHarness } from './agent.model.ts';
import type { GitHub } from './github.model.ts';
import type { Workspace } from './workspace.model.ts';

/** The DAOs of the threads, and of the agents and environments they can have, which live threads write through and the HTTP handlers read. */
export interface ThreadDaos {
  readonly agentDao: AgentDao;
  readonly environmentDao: EnvironmentDao;
  readonly threadDao: ThreadDao;
  readonly threadMessageDao: ThreadMessageDao;
  readonly threadTurnDao: ThreadTurnDao;
  readonly threadToolCallDao: ThreadToolCallDao;
  readonly threadSessionDao: ThreadSessionDao;
  readonly workingCopyDao: WorkingCopyDao;
}

/** What a thread runs on: the harnesses this server can run, of which it takes that of its agent, and where agents work. */
export interface ThreadRuntime {
  readonly harnesses: ReadonlyMap<HarnessId, AgentHarness>;
  readonly workspace: Workspace;
  readonly workingCopyRegistry: WorkingCopyRegistry;
}

/** What the HTTP handlers and the WebSocket server use, built once by `server.ts`. */
export interface AppContext extends ThreadDaos {
  readonly db: DbClient;
  readonly agentRegistry: AgentRegistry;
  readonly environmentRegistry: EnvironmentRegistry;
  readonly liveThreadRegistry: LiveThreadRegistry;
  readonly workingCopyRegistry: WorkingCopyRegistry;
  readonly gitHub: GitHub;
}
