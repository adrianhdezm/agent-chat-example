import { AgentDao } from '../../src/agent/storage/agent.dao.ts';
import { type DbClient, createDbClient } from '../../src/platform/database/client.ts';
import { applyMigrations } from '../../src/platform/database/migrations.ts';
import { ThreadMessageDao } from '../../src/thread/storage/thread-message.dao.ts';
import { ThreadSessionDao } from '../../src/thread/storage/thread-session.dao.ts';
import { ThreadToolCallDao } from '../../src/thread/storage/thread-tool-call.dao.ts';
import { ThreadTurnDao } from '../../src/thread/storage/thread-turn.dao.ts';
import { ThreadDao } from '../../src/thread/storage/thread.dao.ts';
import type { ThreadModel } from '../../src/thread/storage/thread.schema.ts';
import type { ThreadDaos } from '../../src/thread/thread.service.ts';

export interface TestDb extends ThreadDaos {
  readonly agentDao: AgentDao;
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
    threadDao: new ThreadDao(db),
    threadMessageDao: new ThreadMessageDao(db),
    threadTurnDao: new ThreadTurnDao(db),
    threadToolCallDao: new ThreadToolCallDao(db),
    threadSessionDao: new ThreadSessionDao(db),
    close: () => {
      sqlite.close();
    }
  };
}

/** A thread saved straight through its DAO, untitled unless a title is given, as the registry creates one. */
export function seedThread({ threadDao }: Pick<ThreadDaos, 'threadDao'>, title?: string): ThreadModel {
  return threadDao.create({ title: title ?? 'New Thread', hasOwnTitle: title !== undefined });
}
