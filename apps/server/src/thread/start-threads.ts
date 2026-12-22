import { createActor, toPromise } from 'xstate';

import type { ServerEvent } from '@cortex/protocol';

import type { AgentService } from '../agent/index.ts';
import { type HarnessChoice, createHarnessRunner } from '../harness/index.ts';
import type { DbClient } from '../platform/database/client.ts';
import { ThreadMessageDao } from './storage/thread-message.dao.ts';
import { ThreadSessionDao } from './storage/thread-session.dao.ts';
import { ThreadToolCallDao } from './storage/thread-tool-call.dao.ts';
import { ThreadTurnDao } from './storage/thread-turn.dao.ts';
import { ThreadDao } from './storage/thread.dao.ts';
import { type ThreadRegistry, createRegistryMachine } from './thread-registry.actor.ts';
import { createThreadMachine } from './thread.actor.ts';
import { ThreadCommands } from './thread.commands.ts';
import { ThreadService } from './thread.service.ts';
import type { Workspace } from './workspace.service.ts';

/** What the threads stand on. */
export interface ThreadsDeps {
  readonly db: DbClient;
  readonly agents: AgentService;
  readonly choice: HarnessChoice;
  readonly workspace: Workspace;
  /** Tells one client, by the id of its connection. */
  readonly tell: (connectionId: string, event: ServerEvent) => void;
}

/** The threads of a server that runs. */
export interface Threads {
  readonly service: ThreadService;
  /** The live ones. It says `threads_changed` when the list of threads has changed. */
  readonly registry: ThreadRegistry;
  /** What the clients ask of them over the socket. */
  readonly commands: ThreadCommands;
  /** Keeps what was said and closes every live thread, and settles once the process of each agent has ended. */
  readonly close: () => Promise<void>;
}

/** Builds the threads and starts their registry, and ends the turns that were under way when the server last stopped. */
export function startThreads({ db, agents, choice, workspace, tell }: ThreadsDeps): Threads {
  const daos = {
    threadDao: new ThreadDao(db),
    threadMessageDao: new ThreadMessageDao(db),
    threadTurnDao: new ThreadTurnDao(db),
    threadToolCallDao: new ThreadToolCallDao(db),
    threadSessionDao: new ThreadSessionDao(db)
  };
  // The service and the registry need each other: the service reads the registry only once both are built.
  const service = new ThreadService({ daos, agents, registry: () => registry, choice, workspace });
  const { harnesses } = choice;
  const runner = createHarnessRunner(harnesses);
  const threadMachine = createThreadMachine({ threads: service, harnesses, workspace, tell, harnessMachine: runner.machine });
  const registry = createActor(createRegistryMachine({ threadMachine, tell })).start();
  service.endInterruptedTurns();
  return {
    service,
    registry,
    commands: new ThreadCommands({ threads: service, registry }),
    close: async () => {
      registry.send({ type: 'close' });
      await toPromise(registry);
      await runner.settled();
    }
  };
}
