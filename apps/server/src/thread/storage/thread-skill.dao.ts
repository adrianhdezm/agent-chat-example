import { asc, eq } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import { type ReplaceThreadSkillsInput, type ThreadSkillModel, threadSkill } from './thread-skill.schema.ts';

export class ThreadSkillDao {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  /** The thread's skills, by name. */
  listByThread({ threadId }: { readonly threadId: string }): ThreadSkillModel[] {
    return this.#db.select().from(threadSkill).where(eq(threadSkill.threadId, threadId)).orderBy(asc(threadSkill.name)).all();
  }

  /** What every thread's skills are called, what they do and whether a message can call them, by name, without what they say: for the list of threads. */
  listNames(): Pick<ThreadSkillModel, 'threadId' | 'name' | 'description' | 'isUserInvocable'>[] {
    const { threadId, name, description, isUserInvocable } = threadSkill;
    return this.#db.select({ threadId, name, description, isUserInvocable }).from(threadSkill).orderBy(asc(name)).all();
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
