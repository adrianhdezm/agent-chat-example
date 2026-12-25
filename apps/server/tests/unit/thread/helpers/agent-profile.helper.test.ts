import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { toAgentProfile } from '../../../../src/thread/helpers/agent-profile.helper.ts';
import { type TestDb, createTestDb, seedThread } from '../../../utils/test-db.ts';

describe('agent-profile.helper', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  it.each([
    ['its model', 'claude-opus-5-6', 'claude-opus-5-6'],
    ['the default of its harness, when it names none', null, 'claude-opus-5-5'],
    ['that default, once its model is no longer there', 'claude-x', 'claude-opus-5-5']
  ])('runs a thread on %s', (_case, model, expected) => {
    const thread = { ...seedThread(daos), model };

    expect(toAgentProfile(thread, { harnessModel: 'claude-opus-5-5', skills: [], mcpServers: [], repositories: [] }).model).toBe(expected);
  });

  it('tells an agent of the repositories in its folder, when there are any', () => {
    const thread = seedThread(daos);

    const [without, instructed] = [
      [],
      [
        { name: 'api', setupCommand: null },
        { name: 'web', setupCommand: 'pnpm install' }
      ]
    ].map(
      (repositories) => toAgentProfile(thread, { harnessModel: 'claude-opus-5-5', skills: [], mcpServers: [], repositories }).instructions
    );

    expect(without).not.toContain('repositories');
    expect(instructed).toContain('- api/\n- web/, set up already with: pnpm install\n');
  });
});
