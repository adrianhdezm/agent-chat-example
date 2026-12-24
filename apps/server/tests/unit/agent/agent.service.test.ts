import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../../src/agent/agent.constants.ts';
import { type AgentHooks, AgentService } from '../../../src/agent/agent.service.ts';
import { ConflictError } from '../../../src/platform/errors/conflict.error.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';

const writer = {
  name: 'Writer',
  harness: 'claude',
  model: null,
  effort: null,
  instructions: '',
  skillIds: [] as string[],
  mcpServerIds: [] as string[]
} as const;

const [notes, review, gone] = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
];

describe('agent.service', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  /** The agents, with every skill and MCP server there but `gone`. */
  const agentsWith = (hooks: Partial<AgentHooks> = {}): AgentService =>
    new AgentService(daos.db, {
      beforeDelete: () => undefined,
      hasSkill: (id) => id !== gone,
      hasMcpServer: (id) => id !== gone,
      ...hooks
    });

  it('calls beforeDelete while the agent is still there, then deletes it', () => {
    const found: (string | undefined)[] = [];
    const agents: AgentService = agentsWith({ beforeDelete: (id) => found.push(agents.find(id)?.name) });
    const { id } = agents.create(writer);

    agents.delete(id);

    expect(found).toEqual(['Writer']);
    expect(agents.find(id)).toBeNull();
  });

  it('keeps the agent, and says nothing changed, when beforeDelete throws', () => {
    // Arrange
    const agents = agentsWith({
      beforeDelete: () => {
        throw new Error('not moved');
      }
    });
    const { id } = agents.create(writer);
    const onChange = vi.fn();
    agents.onAgentsChange(onChange);

    // Act and assert
    expect(() => {
      agents.delete(id);
    }).toThrow('not moved');
    expect(agents.find(id)?.name).toBe('Writer');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not call beforeDelete for a built-in agent, which it refuses to delete', () => {
    const beforeDelete = vi.fn();
    const agents = agentsWith({ beforeDelete });

    expect(() => {
      agents.delete(BUILT_IN_AGENT_ID.claude);
    }).toThrow(ConflictError);
    expect(beforeDelete).not.toHaveBeenCalled();
  });

  it('gives an agent the skills it names, each once, and keeps them when something else of it changes', () => {
    const agents = agentsWith();

    const { id, skillIds } = agents.create({ ...writer, skillIds: [notes, review, notes] });
    const renamed = agents.update(id, { name: 'Editor' });

    expect(skillIds).toEqual([notes, review]);
    expect(renamed.skillIds).toEqual([notes, review]);
  });

  it('refuses a skill there is not, for a new agent and for one there is, which stays as it was', () => {
    const agents = agentsWith();
    const { id } = agents.create({ ...writer, skillIds: [notes] });

    expect(() => agents.create({ ...writer, name: 'Other', skillIds: [gone] })).toThrow(ConflictError);
    expect(() => agents.update(id, { skillIds: [notes, gone] })).toThrow(/skills is gone/);
    expect(agents.list().map(({ name }) => name)).toEqual(['Claude', 'Codex', 'Writer']);
    expect(agents.find(id)?.skillIds).toEqual([notes]);
  });

  it('lets the skills of a built-in agent change, and nothing else of it', () => {
    const agents = agentsWith();

    const changed = agents.update(BUILT_IN_AGENT_ID.codex, { skillIds: [review] });

    expect(changed).toMatchObject({ name: 'Codex', isBuiltIn: true, skillIds: [review] });
    expect(() => agents.update(BUILT_IN_AGENT_ID.codex, { skillIds: [], instructions: 'Be brief.' })).toThrow(
      /only its skills and its MCP servers can be changed/
    );
    expect(agents.find(BUILT_IN_AGENT_ID.codex)).toMatchObject({ instructions: '', skillIds: [review] });
  });

  it('takes a skill from every agent that has it, and says the agents changed only when one had it', () => {
    // Arrange
    const agents = agentsWith();
    const { id } = agents.create({ ...writer, skillIds: [notes, review] });
    agents.update(BUILT_IN_AGENT_ID.claude, { skillIds: [review] });
    const onChange = vi.fn();
    agents.onAgentsChange(onChange);

    // Act
    agents.forgetSkill(review);
    agents.forgetSkill(gone);

    // Assert
    expect(agents.find(id)?.skillIds).toEqual([notes]);
    expect(agents.find(BUILT_IN_AGENT_ID.claude)?.skillIds).toEqual([]);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('has the MCP servers it is given, each once, refuses one there is not, and lets those of a built-in agent change', () => {
    const agents = agentsWith();

    const { id, mcpServerIds } = agents.create({ ...writer, mcpServerIds: [notes, review, notes] });
    const builtIn = agents.update(BUILT_IN_AGENT_ID.codex, { mcpServerIds: [review] });

    expect(mcpServerIds).toEqual([notes, review]);
    expect(builtIn).toMatchObject({ isBuiltIn: true, skillIds: [], mcpServerIds: [review] });
    expect(() => agents.update(id, { mcpServerIds: [gone] })).toThrow(/MCP servers is gone/);
    expect(agents.find(id)?.mcpServerIds).toEqual([notes, review]);
  });

  it('takes an MCP server from every agent that has it, and says the agents changed only when one had it', () => {
    // Arrange
    const agents = agentsWith();
    const { id } = agents.create({ ...writer, skillIds: [review], mcpServerIds: [notes, review] });
    const onChange = vi.fn();
    agents.onAgentsChange(onChange);

    // Act
    agents.forgetMcpServer(review);
    agents.forgetMcpServer(gone);

    // Assert
    expect(agents.find(id)).toMatchObject({ skillIds: [review], mcpServerIds: [notes] });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
