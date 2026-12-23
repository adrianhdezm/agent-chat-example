import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BUILT_IN_AGENT_ID } from '../../../../src/agent/agent.constants.ts';
import type { CreateAgentInput } from '../../../../src/agent/storage/agent.schema.ts';
import { NotFoundError } from '../../../../src/platform/errors/not-found.error.ts';
import { type TestDb, createTestDb } from '../../../utils/test-db.ts';

function agentNamed(name: string): CreateAgentInput {
  return { name, harness: 'claude', model: null, effort: null, instructions: 'Be brief.' };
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
});
