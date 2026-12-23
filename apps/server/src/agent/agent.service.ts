import { type Agent, type AgentChanges, HARNESS_NAME, type HarnessId, type NewAgent, isModelOf } from '@cortex/protocol';

import type { DbClient } from '../platform/database/client.ts';
import { ConflictError } from '../platform/errors/conflict.error.ts';
import { NotFoundError } from '../platform/errors/not-found.error.ts';
import { Emitter } from '../platform/lib/emitter.ts';
import { BUILT_IN_AGENT_ID } from './agent.constants.ts';
import { AgentDao } from './storage/agent.dao.ts';
import { toAgent } from './storage/agent.mapper.ts';
import type { AgentModel } from './storage/agent.schema.ts';

/** What the server connects the agents to. */
export interface AgentHooks {
  /** Called with the agent's id before it is deleted, while it is still there. If it throws, the agent stays. */
  readonly beforeDelete: (agentId: string) => void;
}

/** The agents there are: the only way to read or change one. It tells who shows them of each change, and knows nothing of who is with one. */
export class AgentService {
  readonly #agentDao: AgentDao;
  readonly #beforeDelete: AgentHooks['beforeDelete'];
  readonly #changes = new Emitter();

  constructor(db: DbClient, { beforeDelete }: AgentHooks) {
    this.#agentDao = new AgentDao(db);
    this.#beforeDelete = beforeDelete;
  }

  /** Calls the listener when an agent is created, changed or deleted. */
  onAgentsChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  list(): Agent[] {
    return this.#agentDao.listAll().map(toAgent);
  }

  /** The agent with that id, or `null` when there is none. */
  find(id: string): Agent | null {
    const agent = this.#agentDao.get({ id });
    return agent && toAgent(agent);
  }

  /** The agent that is the harness as it is. Throws `NotFoundError` when it is not there, which only a broken database can cause. */
  builtIn(harness: HarnessId): Agent {
    const id = BUILT_IN_AGENT_ID[harness];
    const agent = this.find(id);
    if (!agent) {
      throw new NotFoundError('Agent', id);
    }
    return agent;
  }

  /** Throws `ConflictError` when another agent has its name. */
  create(input: NewAgent): Agent {
    this.#requireFreeName(input.name);
    const created = this.#agentDao.create(input);
    this.#changes.emit();
    return toAgent(created);
  }

  /** Throws `NotFoundError` when there is no such agent, and `ConflictError` for a built-in one, a name another has or a model its harness has not. */
  update(id: string, changes: AgentChanges): Agent {
    const saved = this.#requireOwn(id);
    if (changes.name !== undefined) {
      this.#requireFreeName(changes.name, id);
    }
    if (changes.harness !== undefined || changes.model !== undefined) {
      const { harness, ...changed } = { ...toAgent(saved), ...changes };
      const model: string | null = changed.model;
      if (model !== null && !isModelOf(harness, model)) {
        throw new ConflictError(`${HARNESS_NAME[harness]} has no model ${model}`);
      }
    }
    const updated = this.#agentDao.update({ ...changes, id });
    this.#changes.emit();
    return toAgent(updated);
  }

  /** Throws `NotFoundError` when there is no such agent, and `ConflictError` for a built-in one. */
  delete(id: string): void {
    this.#requireOwn(id);
    this.#beforeDelete(id);
    this.#agentDao.delete({ id });
    this.#changes.emit();
  }

  /** The agent, as it is saved. Throws unless there is one, and someone made it. */
  #requireOwn(id: string): AgentModel {
    const agent = this.#agentDao.get({ id });
    if (!agent) {
      throw new NotFoundError('Agent', id);
    }
    if (agent.isBuiltIn) {
      throw new ConflictError(`${agent.name} is built in, and cannot be changed or deleted`);
    }
    return agent;
  }

  #requireFreeName(name: string, ownId?: string): void {
    const holder = this.#agentDao.getByName({ name });
    if (holder && holder.id !== ownId) {
      throw new ConflictError(`There is already an agent named ${holder.name}`);
    }
  }
}
