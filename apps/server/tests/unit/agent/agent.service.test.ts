import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../../src/agent/agent.constants.ts';
import { AgentService } from '../../../src/agent/agent.service.ts';
import { ConflictError } from '../../../src/platform/errors/conflict.error.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';

const writer = { name: 'Writer', harness: 'claude', model: null, effort: null, instructions: '' } as const;

describe('agent.service', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('calls beforeDelete while the agent is still there, then deletes it', () => {
    const found: (string | undefined)[] = [];
    const agents = new AgentService(daos.db, { beforeDelete: (id) => found.push(agents.find(id)?.name) });
    const { id } = agents.create(writer);

    agents.delete(id);

    expect(found).toEqual(['Writer']);
    expect(agents.find(id)).toBeNull();
  });

  it('keeps the agent, and says nothing changed, when beforeDelete throws', () => {
    // Arrange
    const agents = new AgentService(daos.db, {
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
    const agents = new AgentService(daos.db, { beforeDelete });

    expect(() => {
      agents.delete(BUILT_IN_AGENT_ID.claude);
    }).toThrow(ConflictError);
    expect(beforeDelete).not.toHaveBeenCalled();
  });
});
