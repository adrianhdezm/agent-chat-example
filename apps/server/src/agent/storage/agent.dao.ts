import { asc, desc, eq, sql } from 'drizzle-orm';

import type { DbClient } from '../../platform/database/client.ts';
import type { Dao, IdInput } from '../../platform/database/dao.interface.ts';
import { NotFoundError } from '../../platform/errors/not-found.error.ts';
import { type AgentModel, type CreateAgentInput, type UpdateAgentInput, agent } from './agent.schema.ts';

export class AgentDao implements Dao<AgentModel, CreateAgentInput, UpdateAgentInput> {
  readonly #db: DbClient;

  constructor(db: DbClient) {
    this.#db = db;
  }

  get({ id }: IdInput): AgentModel | null {
    return this.#db.select().from(agent).where(eq(agent.id, id)).get() ?? null;
  }

  /** The agent with that name, in any case: no two share one. */
  getByName({ name }: { readonly name: string }): AgentModel | null {
    return (
      this.#db
        .select()
        .from(agent)
        .where(sql`lower(${agent.name}) = lower(${name})`)
        .get() ?? null
    );
  }

  /** Every agent, the built-in ones first, then by name. */
  listAll(): AgentModel[] {
    return this.#db
      .select()
      .from(agent)
      .orderBy(desc(agent.isBuiltIn), asc(sql`lower(${agent.name})`))
      .all();
  }

  /** The agents that have the skill. */
  listBySkill({ skillId }: { readonly skillId: string }): AgentModel[] {
    return this.#db
      .select()
      .from(agent)
      .where(sql`exists (select 1 from json_each(${agent.skillIds}) where value = ${skillId})`)
      .all();
  }

  /** The agents that have the MCP server. */
  listByMcpServer({ mcpServerId }: { readonly mcpServerId: string }): AgentModel[] {
    return this.#db
      .select()
      .from(agent)
      .where(sql`exists (select 1 from json_each(${agent.mcpServerIds}) where value = ${mcpServerId})`)
      .all();
  }

  create(input: CreateAgentInput): AgentModel {
    return this.#db.insert(agent).values(input).returning().get();
  }

  update({ id, ...changes }: UpdateAgentInput): AgentModel {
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

  /** Deletes the agent. What must happen first is `AgentService`'s to see to. */
  delete({ id }: IdInput): void {
    const { changes } = this.#db.delete(agent).where(eq(agent.id, id)).run();
    if (changes === 0) {
      throw new NotFoundError('Agent', id);
    }
  }
}
