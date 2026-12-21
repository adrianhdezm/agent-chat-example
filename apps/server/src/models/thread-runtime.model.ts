import type { HarnessId } from '@cortex/protocol';

import type { AgentDao } from '../daos/agent.dao.ts';
import type { ThreadMessageDao } from '../daos/thread-message.dao.ts';
import type { ThreadSessionDao } from '../daos/thread-session.dao.ts';
import type { ThreadToolCallDao } from '../daos/thread-tool-call.dao.ts';
import type { ThreadTurnDao } from '../daos/thread-turn.dao.ts';
import type { ThreadDao } from '../daos/thread.dao.ts';
import type { Harness } from './harness.model.ts';
import type { Workspace } from './workspace.model.ts';

/** The DAOs of the threads, and of the agents they can have, which the thread services read and write through. */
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
