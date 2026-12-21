import type { Agent, NewAgent } from '@cortex/protocol';

import type { AgentDao } from '../daos/agent.dao.ts';
import { toAgent } from '../helpers/agent-row.helper.ts';
import { Emitter } from '../helpers/emitter.helper.ts';
import { ConflictError } from '../models/conflict-error.model.ts';
import { NotFoundError } from '../models/not-found-error.model.ts';
import type { LiveThreadRegistryService } from './live-thread-registry.service.ts';

/**
 * What changes the agents a thread can be with, and tells who shows them. Threads that began with one keep it as it was when it is
 * changed, and go on with the built-in one of their harness when it is deleted.
 */
export class AgentService {
  readonly #agentDao: AgentDao;
  readonly #liveThreadRegistryService: LiveThreadRegistryService;
  readonly #changes = new Emitter();

  constructor(agentDao: AgentDao, liveThreadRegistryService: LiveThreadRegistryService) {
    this.#agentDao = agentDao;
    this.#liveThreadRegistryService = liveThreadRegistryService;
  }

  /** Calls the listener when an agent is created, changed or deleted. */
  onAgentsChange(listener: () => void): void {
    this.#changes.on(listener);
  }

  list(): Agent[] {
    return this.#agentDao.listAll().map(toAgent);
  }

  /** Throws `ConflictError` when another agent has its name. */
  create(input: NewAgent): Agent {
    this.#requireFreeName(input.name);
    const created = this.#agentDao.create(input);
    this.#changes.emit();
    return toAgent(created);
  }

  /** Throws `NotFoundError` when there is no such agent, and `ConflictError` for a built-in one or a name another has. */
  update(id: string, changes: Partial<NewAgent>): Agent {
    this.#requireOwn(id);
    if (changes.name !== undefined) {
      this.#requireFreeName(changes.name, id);
    }
    const updated = this.#agentDao.update({ ...changes, id });
    this.#changes.emit();
    return toAgent(updated);
  }

  /** Throws `NotFoundError` when there is no such agent, and `ConflictError` for a built-in one. */
  delete(id: string): void {
    this.#requireOwn(id);
    // First, so that no thread is left with an agent that is gone.
    this.#liveThreadRegistryService.moveToBuiltIn(id);
    this.#agentDao.delete({ id });
    this.#changes.emit();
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
}
