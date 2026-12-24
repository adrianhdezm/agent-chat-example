import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HarnessService } from '../../../src/harness/harness.service.ts';
import { HarnessSettingsDao } from '../../../src/harness/storage/harness-settings.dao.ts';
import { ConflictError } from '../../../src/platform/errors/conflict.error.ts';
import { DEFAULT_MODELS, fakeHarness, fakeHarnesses, noMcpAccess } from '../../utils/fake-harness.ts';
import { type TestDb, createTestDb } from '../../utils/test-db.ts';

describe('harness.service', () => {
  let daos: TestDb;
  beforeEach(() => {
    daos = createTestDb();
  });
  afterEach(() => {
    daos.close();
  });

  /** A server with credentials for Claude alone. */
  const onlyClaude = () =>
    new HarnessService(
      daos.db,
      { harnesses: new Map([['claude', fakeHarness().harness]]), defaultHarness: 'claude', defaultModels: DEFAULT_MODELS },
      noMcpAccess
    );

  it('keeps the defaults that were picked through a restart, each apart from the others, and says that they changed', () => {
    // Arrange
    const { harnesses } = fakeHarnesses(daos.db);
    const onChange = vi.fn();
    harnesses.onHarnessesChange(onChange);

    // Act
    harnesses.change('codex', { defaultModel: 'gpt-6-luna' });
    harnesses.change('claude', { isDefault: true });
    harnesses.change('codex', { isDefault: true });

    // Assert
    expect(onChange).toHaveBeenCalledTimes(3);
    const { harnesses: restarted } = fakeHarnesses(daos.db);
    expect(restarted.describe()).toEqual({
      harnesses: [
        { id: 'claude', isAvailable: true, defaultModel: DEFAULT_MODELS.claude },
        { id: 'codex', isAvailable: true, defaultModel: 'gpt-6-luna' }
      ],
      defaultHarness: 'codex'
    });
  });

  it('goes back to its own defaults once those picked are no longer there', () => {
    const settingsDao = new HarnessSettingsDao(daos.db);
    settingsDao.save({ harness: 'codex', isDefault: true });
    settingsDao.save({ harness: 'claude', defaultModel: 'claude-x' });

    const harnesses = onlyClaude();

    expect(harnesses.defaultHarness).toBe('claude');
    expect(harnesses.defaultModel('claude')).toBe(DEFAULT_MODELS.claude);
  });

  it.each([
    ['a model of another harness', { defaultModel: 'claude-opus-5-6' }, 'claude-opus-5-6 is not a model of Codex. Pick one of its own.'],
    ['new threads on a harness it cannot run', { isDefault: true }, 'Codex is not set up on this server.']
  ] as const)('refuses %s, and changes nothing', (_case, changes, message) => {
    const harnesses = onlyClaude();
    const before = harnesses.describe();

    expect(() => harnesses.change('codex', changes)).toThrow(new ConflictError(message));
    expect(harnesses.describe()).toEqual(before);
  });
});
