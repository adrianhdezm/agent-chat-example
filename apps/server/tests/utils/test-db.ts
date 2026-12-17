import { AgentDao } from '../../src/daos/agent.dao.ts';
import { EnvironmentDao } from '../../src/daos/environment.dao.ts';
import { ThreadMessageDao } from '../../src/daos/thread-message.dao.ts';
import { ThreadSessionDao } from '../../src/daos/thread-session.dao.ts';
import { ThreadToolCallDao } from '../../src/daos/thread-tool-call.dao.ts';
import { ThreadTurnDao } from '../../src/daos/thread-turn.dao.ts';
import { ThreadDao } from '../../src/daos/thread.dao.ts';
import { WorkingCopyDao } from '../../src/daos/working-copy.dao.ts';
import { type DbClient, applyMigrations, createDbClient } from '../../src/db/client.ts';
import type { ThreadRow } from '../../src/db/schemas/thread.schema.ts';
import type { ThreadDaos } from '../../src/models/app-context.model.ts';

export interface TestDb extends ThreadDaos {
  readonly db: DbClient;
  readonly close: () => void;
}

/** A database of its own, in memory and migrated as the server's is, with the DAOs on it. */
export function createTestDb(): TestDb {
  const { sqlite, db } = createDbClient(':memory:');
  applyMigrations(db);
  return {
    db,
    agentDao: new AgentDao(db),
    environmentDao: new EnvironmentDao(db),
    threadDao: new ThreadDao(db),
    threadMessageDao: new ThreadMessageDao(db),
    threadTurnDao: new ThreadTurnDao(db),
    threadToolCallDao: new ThreadToolCallDao(db),
    threadSessionDao: new ThreadSessionDao(db),
    workingCopyDao: new WorkingCopyDao(db),
    close: () => {
      sqlite.close();
    }
  };
}

/** A thread saved straight through its DAO, untitled unless a title is given, as the registry creates one. */
export function seedThread({ threadDao }: Pick<ThreadDaos, 'threadDao'>, title?: string): ThreadRow {
  return threadDao.create({ title: title ?? 'New Thread', hasOwnTitle: title !== undefined });
}
