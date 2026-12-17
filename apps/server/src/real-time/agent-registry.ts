import type { AgentChanges, NewAgent } from '@cortex/protocol';

import type { AgentDao } from '../daos/agent.dao.ts';
import type { AgentRow } from '../db/schemas/agent.schema.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/error.model.ts';
import type { LiveThreadRegistry } from './live-thread-registry.ts';

/**
 * What changes the agents a thread can be with, and tells who shows them. Threads that began with one keep it as it was when it is
 * changed, and go on with the built-in one of their harness when it is deleted.
 */
export class AgentRegistry {
  readonly #agentDao: AgentDao;
  readonly #liveThreadRegistry: LiveThreadRegistry;
  readonly #listeners = new Set<() => void>();

  constructor(agentDao: AgentDao, liveThreadRegistry: LiveThreadRegistry) {
    this.#agentDao = agentDao;
    this.#liveThreadRegistry = liveThreadRegistry;
  }

  /** Calls the listener when an agent is created, changed or deleted. */
  onAgentsChange(listener: () => void): void {
    this.#listeners.add(listener);
  }

  create(input: NewAgent): AgentRow {
    this.#requireFreeName(input.name);
    const created = this.#agentDao.create(input);
    this.#notify();
    return created;
  }

  update(id: string, changes: AgentChanges): AgentRow {
    this.#requireOwn(id);
    if (changes.name !== undefined) {
      this.#requireFreeName(changes.name, id);
    }
    const updated = this.#agentDao.update({ ...changes, id });
    this.#notify();
    return updated;
  }

  delete(id: string): void {
    this.#requireOwn(id);
    // First, so that no thread is left with an agent that is gone.
    this.#liveThreadRegistry.moveToBuiltIn(id);
    this.#agentDao.delete({ id });
    this.#notify();
  }

  /** Throws unless there is such an agent, and someone made it. */
  #requireOwn(id: string): void {
    const agent = this.#agentDao.get({ id });
    if (!agent) {
      throw new NotFoundError('Agent', id);
    }
    if (agent.isBuiltIn) {
      throw new ConflictError(`${agent.name} is built in, and cannot be changed or deleted`);
    }
  }

  #requireFreeName(name: string, ownId?: string): void {
    const holder = this.#agentDao.getByName({ name });
    if (holder && holder.id !== ownId) {
      throw new ConflictError(`There is already an agent named ${holder.name}`);
    }
  }

  #notify(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}
