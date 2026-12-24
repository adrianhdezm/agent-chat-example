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
  /** Whether there is a skill with that id: an agent is given only skills there are. */
  readonly hasSkill: (skillId: string) => boolean;
  /** Whether there is an MCP server with that id, for the same reason. */
  readonly hasMcpServer: (mcpServerId: string) => boolean;
}

/**
 * The agents there are: the only way to read or change one. It tells who shows them of each change, and knows nothing of who is with
 * one. Of the skills and the MCP servers it knows the ids an agent has, and asks the server whether there is one.
 */
export class AgentService {
  readonly #agentDao: AgentDao;
  readonly #beforeDelete: AgentHooks['beforeDelete'];
  readonly #hasSkill: AgentHooks['hasSkill'];
  readonly #hasMcpServer: AgentHooks['hasMcpServer'];
  readonly #changes = new Emitter();

  constructor(db: DbClient, { beforeDelete, hasSkill, hasMcpServer }: AgentHooks) {
    this.#agentDao = new AgentDao(db);
    this.#beforeDelete = beforeDelete;
    this.#hasSkill = hasSkill;
    this.#hasMcpServer = hasMcpServer;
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

  /** Throws `ConflictError` when another agent has its name, or it names a skill or an MCP server there is not. */
  create(input: NewAgent): Agent {
    this.#requireFreeName(input.name);
    const { skillIds, mcpServerIds } = input;
    const known = { skillIds: this.#requireSkills(skillIds), mcpServerIds: this.#requireMcpServers(mcpServerIds) };
    const created = this.#agentDao.create({ ...input, ...known });
    this.#changes.emit();
    return toAgent(created);
  }

  /**
   * Throws `NotFoundError` when there is no such agent, and `ConflictError` for a name another has, a model its harness has not, a
   * skill or an MCP server there is not, and for a built-in agent when anything but its skills and its MCP servers is to change.
   */
  update(id: string, { skillIds, mcpServerIds, ...changes }: AgentChanges): Agent {
    const saved = this.#require(id);
    if (saved.isBuiltIn && Object.keys(changes).length > 0) {
      throw new ConflictError(`${saved.name} is built in: only its skills and its MCP servers can be changed`);
    }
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
    const known = {
      ...(skillIds === undefined ? {} : { skillIds: this.#requireSkills(skillIds) }),
      ...(mcpServerIds === undefined ? {} : { mcpServerIds: this.#requireMcpServers(mcpServerIds) })
    };
    const updated = this.#agentDao.update({ ...changes, ...known, id });
    this.#changes.emit();
    return toAgent(updated);
  }

  /** Throws `NotFoundError` when there is no such agent, and `ConflictError` for a built-in one. */
  delete(id: string): void {
    const agent = this.#require(id);
    if (agent.isBuiltIn) {
      throw new ConflictError(`${agent.name} is built in, and cannot be deleted`);
    }
    this.#beforeDelete(id);
    this.#agentDao.delete({ id });
    this.#changes.emit();
  }

  /** Takes a skill from every agent that has it, as when it is deleted. */
  forgetSkill(skillId: string): void {
    const holders = this.#agentDao.listBySkill({ skillId });
    for (const { id, skillIds } of holders) {
      this.#agentDao.update({ id, skillIds: skillIds.filter((held) => held !== skillId) });
    }
    if (holders.length > 0) {
      this.#changes.emit();
    }
  }

  /** Takes an MCP server from every agent that has it, as when it is deleted. */
  forgetMcpServer(mcpServerId: string): void {
    const holders = this.#agentDao.listByMcpServer({ mcpServerId });
    for (const { id, mcpServerIds } of holders) {
      this.#agentDao.update({ id, mcpServerIds: mcpServerIds.filter((held) => held !== mcpServerId) });
    }
    if (holders.length > 0) {
      this.#changes.emit();
    }
  }

  /** The agent, as it is saved. Throws unless there is one. */
  #require(id: string): AgentModel {
    const agent = this.#agentDao.get({ id });
    if (!agent) {
      throw new NotFoundError('Agent', id);
    }
    return agent;
  }

  /** The ids, each once. Throws unless there is a skill for each. */
  #requireSkills(skillIds: readonly string[]): string[] {
    const ids = [...new Set(skillIds)];
    if (!ids.every((id) => this.#hasSkill(id))) {
      throw new ConflictError('One of these skills is gone. Pick among those there are.');
    }
    return ids;
  }

  /** The ids, each once. Throws unless there is an MCP server for each. */
  #requireMcpServers(mcpServerIds: readonly string[]): string[] {
    const ids = [...new Set(mcpServerIds)];
    if (!ids.every((id) => this.#hasMcpServer(id))) {
      throw new ConflictError('One of these MCP servers is gone. Pick among those there are.');
    }
    return ids;
  }

  #requireFreeName(name: string, ownId?: string): void {
    const holder = this.#agentDao.getByName({ name });
    if (holder && holder.id !== ownId) {
      throw new ConflictError(`There is already an agent named ${holder.name}`);
    }
  }
}
