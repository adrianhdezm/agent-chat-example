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
    ['the default, once its model is no longer there', 'claude-x', null]
  ])('runs a thread on %s', (_case, model, expected) => {
    const thread = { ...seedThread(daos), model };

    expect(toAgentProfile(thread, [], []).model).toBe(expected);
  });
});
