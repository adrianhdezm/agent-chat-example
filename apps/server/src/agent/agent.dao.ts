import { asc, desc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../platform/database/client.ts';
import type { Dao, IdInput } from '../platform/database/dao.ts';
import { NotFoundError } from '../platform/errors/not-found-error.ts';
import { type AgentRow, type CreateAgentInput, type UpdateAgentInput, agent } from './agent.schema.ts';

export class AgentDao implements Dao<AgentRow, CreateAgentInput, UpdateAgentInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ id }: IdInput): AgentRow | null {
    return this.#db.select().from(agent).where(eq(agent.id, id)).get() ?? null;
  }

  /** The agent with that name, in any case: no two share one. */
  getByName({ name }: { readonly name: string }): AgentRow | null {
    return (
      this.#db
        .select()
        .from(agent)
        .where(sql`lower(${agent.name}) = lower(${name})`)
        .get() ?? null
    );
  }

  /** Every agent, the built-in ones first, then by name. */
  listAll(): AgentRow[] {
    return this.#db
      .select()
      .from(agent)
      .orderBy(desc(agent.isBuiltIn), asc(sql`lower(${agent.name})`))
      .all();
  }

  create(input: CreateAgentInput): AgentRow {
    return this.#db.insert(agent).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateAgentInput): AgentRow {
    const [row] = this.#db
      .update(agent)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(agent.id, id))
      .returning()
      .all();
    if (!row) {
      throw new NotFoundError('Agent', id);
    }
    return row;
  }

  /** Deletes the agent. The threads with it are another's to move: `AgentService` does. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(agent).where(eq(agent.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Agent', id);
    }
  }
}
