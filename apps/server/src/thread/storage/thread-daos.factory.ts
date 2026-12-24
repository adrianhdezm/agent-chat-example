import type { DbClient } from '../../platform/database/client.ts';
import { ThreadMessageDao } from './thread-message.dao.ts';
import { ThreadSessionDao } from './thread-session.dao.ts';
import { ThreadSkillDao } from './thread-skill.dao.ts';
import { ThreadToolCallDao } from './thread-tool-call.dao.ts';
import { ThreadTurnDao } from './thread-turn.dao.ts';
import { ThreadDao } from './thread.dao.ts';

/** The DAOs of what is saved of the threads. */
export interface ThreadDaos {
  readonly threadDao: ThreadDao;
  readonly threadMessageDao: ThreadMessageDao;
  readonly threadTurnDao: ThreadTurnDao;
  readonly threadToolCallDao: ThreadToolCallDao;
  readonly threadSessionDao: ThreadSessionDao;
  readonly threadSkillDao: ThreadSkillDao;
}

/** The DAOs on one database. */
export function createThreadDaos(db: DbClient): ThreadDaos {
  return {
    threadDao: new ThreadDao(db),
    threadMessageDao: new ThreadMessageDao(db),
    threadTurnDao: new ThreadTurnDao(db),
    threadToolCallDao: new ThreadToolCallDao(db),
    threadSessionDao: new ThreadSessionDao(db),
    threadSkillDao: new ThreadSkillDao(db)
  };
}
