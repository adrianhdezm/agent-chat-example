import { AccessTokenDao } from '../../src/access-token/storage/access-token.dao.ts';
import { AgentDao } from '../../src/agent/storage/agent.dao.ts';
import { McpServerDao } from '../../src/mcp-server/storage/mcp-server.dao.ts';
import { type DbClient, createDbClient } from '../../src/platform/database/client.ts';
import { applyMigrations } from '../../src/platform/database/migrations.ts';
import { ProjectDao } from '../../src/project/storage/project.dao.ts';
import { SkillVersionDao } from '../../src/skill/storage/skill-version.dao.ts';
import { SkillDao } from '../../src/skill/storage/skill.dao.ts';
import { ThreadMessageDao } from '../../src/thread/storage/thread-message.dao.ts';
import { ThreadSessionDao } from '../../src/thread/storage/thread-session.dao.ts';
import { ThreadSkillDao } from '../../src/thread/storage/thread-skill.dao.ts';
import { ThreadToolCallDao } from '../../src/thread/storage/thread-tool-call.dao.ts';
import { ThreadTurnDao } from '../../src/thread/storage/thread-turn.dao.ts';
import { ThreadDao } from '../../src/thread/storage/thread.dao.ts';
import type { ThreadModel } from '../../src/thread/storage/thread.schema.ts';
import type { ThreadDaos } from '../../src/thread/thread.service.ts';

export interface TestDb extends ThreadDaos {
  readonly agentDao: AgentDao;
  readonly projectDao: ProjectDao;
  readonly skillDao: SkillDao;
  readonly skillVersionDao: SkillVersionDao;
  readonly mcpServerDao: McpServerDao;
  readonly accessTokenDao: AccessTokenDao;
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
    projectDao: new ProjectDao(db),
    skillDao: new SkillDao(db),
    skillVersionDao: new SkillVersionDao(db),
    mcpServerDao: new McpServerDao(db),
    accessTokenDao: new AccessTokenDao(db),
    threadDao: new ThreadDao(db),
    threadMessageDao: new ThreadMessageDao(db),
    threadTurnDao: new ThreadTurnDao(db),
    threadToolCallDao: new ThreadToolCallDao(db),
    threadSessionDao: new ThreadSessionDao(db),
    threadSkillDao: new ThreadSkillDao(db),
    close: () => {
      sqlite.close();
    }
  };
}

/** A thread saved straight through its DAO, untitled unless a title is given, as the registry creates one. */
export function seedThread({ threadDao }: Pick<ThreadDaos, 'threadDao'>, title?: string): ThreadModel {
  return threadDao.create({ title: title ?? 'New Thread', hasOwnTitle: title !== undefined });
}
