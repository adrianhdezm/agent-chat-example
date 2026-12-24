import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../../../src/agent/agent.constants.ts';
import type { CreateAgentInput } from '../../../../src/agent/storage/agent.schema.ts';
import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb } from '../../../utils/test-db.ts';

function agentNamed(name: string): CreateAgentInput {
  return { name, harness: 'claude', model: null, effort: null, instructions: 'Be brief.', skillIds: [], mcpServerIds: [] };
}

describe('agent.dao', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it('starts with one built-in agent for each harness, and lists them first, then the others by name', () => {
    daos.agentDao.create(agentNamed('writer'));
    daos.agentDao.create(agentNamed('Artist'));

    expect(daos.agentDao.listAll().map(({ name, isBuiltIn }) => [name, isBuiltIn])).toEqual([
      ['Claude', true],
      ['Codex', true],
      ['Artist', false],
      ['writer', false]
    ]);
    expect(daos.agentDao.get({ id: BUILT_IN_AGENT_ID.codex })).toMatchObject({ name: 'Codex', harness: 'codex', instructions: '' });
  });

  it('finds an agent by its name in any case, and keeps two from sharing one', () => {
    const { id } = daos.agentDao.create(agentNamed('Writer'));

    expect(daos.agentDao.getByName({ name: 'wRITER' })?.id).toBe(id);
    expect(daos.agentDao.getByName({ name: 'Reader' })).toBeNull();
    expect(() => daos.agentDao.create(agentNamed('writer'))).toThrow();
  });

  it('changes only what it is given', () => {
    const { id } = daos.agentDao.create(agentNamed('Writer'));

    daos.agentDao.update({ id, model: 'opus' });

    expect(daos.agentDao.get({ id })).toMatchObject({ name: 'Writer', model: 'opus', effort: null, instructions: 'Be brief.' });
  });

  it('throws when the agent to change or delete is not there', () => {
    const { id } = daos.agentDao.create(agentNamed('Writer'));
    daos.agentDao.delete({ id });

    expect(() => daos.agentDao.update({ id, name: 'Other' })).toThrow(NotFoundError);
    expect(() => {
      daos.agentDao.delete({ id });
    }).toThrow(NotFoundError);
  });

  it('finds the agents that have a skill, and none for a skill nobody has', () => {
    const [notes, review] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
    daos.agentDao.create({ ...agentNamed('Writer'), skillIds: [notes, review] });
    daos.agentDao.create({ ...agentNamed('Reader'), skillIds: [review] });
    daos.agentDao.update({ id: BUILT_IN_AGENT_ID.claude, skillIds: [notes] });

    const names = (skillId: string) =>
      daos.agentDao
        .listBySkill({ skillId })
        .map(({ name }) => name)
        .toSorted();

    expect(names(notes)).toEqual(['Claude', 'Writer']);
    expect(names(review)).toEqual(['Reader', 'Writer']);
    expect(names('33333333-3333-4333-8333-333333333333')).toEqual([]);
    expect(daos.agentDao.get({ id: BUILT_IN_AGENT_ID.codex })?.skillIds).toEqual([]);
  });
});
