import { asc, eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import { type ReplaceThreadSkillsInput, type ThreadSkillModel, type ThreadSkillSummary, threadSkill } from './thread-skill.schema.ts';

export class ThreadSkillDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The thread's skills, by name. */
  listByThread({ threadId }: { readonly threadId: string }): ThreadSkillModel[] {
    return this.#db.select().from(threadSkill).where(eq(threadSkill.threadId, threadId)).orderBy(asc(threadSkill.name)).all();
  }

  /** What is told of every thread's skills, by name, without what they say: for the list of threads. */
  listSummaries(): (ThreadSkillSummary & Pick<ThreadSkillModel, 'threadId'>)[] {
    const { threadId, skillId, version, name, description, invocableBy } = threadSkill;
    return this.#db.select({ threadId, skillId, version, name, description, invocableBy }).from(threadSkill).orderBy(asc(name)).all();
  }

  /** Gives the thread these skills in place of those it had, all or none. */
  replace({ threadId, skills }: ReplaceThreadSkillsInput): void {
    this.#db.transaction((tx) => {
      tx.delete(threadSkill).where(eq(threadSkill.threadId, threadId)).run();
      if (skills.length > 0) {
        tx.insert(threadSkill)
          .values(skills.map((skill) => ({ ...skill, threadId })))
          .run();
      }
    });
  }
}
