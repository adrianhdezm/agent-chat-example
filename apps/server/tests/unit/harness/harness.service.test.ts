import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOGIN_RETRY_MS, LOGIN_WATCH_MS } from '../../../src/harness/harness.constants.ts';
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

  /** A server that is logged in to Claude alone. */
  const onlyClaude = () => {
    const { harness: codex, login } = fakeHarness('codex');
    login.hasCredentials = false;
    const harnesses = new Map([
      ['claude', fakeHarness().harness],
      ['codex', codex]
    ] as const);
    return new HarnessService(daos.db, { harnesses, defaultHarness: 'claude', defaultModels: DEFAULT_MODELS }, noMcpAccess);
  };

  const statusesOf = (harnesses: HarnessService) => harnesses.describe().harnesses.map(({ status }) => status);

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
        { id: 'claude', status: 'checking', defaultModel: DEFAULT_MODELS.claude, home: '/data/claude' },
        { id: 'codex', status: 'checking', defaultModel: 'gpt-6-luna', home: '/data/codex' }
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

  describe('the logins', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('says how each stands once it was tried, and that this changed', async () => {
      // Arrange
      const { harnesses, logins } = fakeHarnesses(daos.db);
      logins.codex.check = 'refused';
      const onChange = vi.fn();
      harnesses.onHarnessesChange(onChange);
      expect(statusesOf(harnesses)).toEqual(['checking', 'checking']);

      // Act
      await harnesses.check();
      await harnesses.check();

      // Assert
      expect(statusesOf(harnesses)).toEqual(['ready', 'refused']);
      expect([harnesses.has('claude'), harnesses.has('codex')]).toEqual([true, false]);
      expect(onChange).toHaveBeenCalledTimes(2);
    });

    it('notices by itself that a harness is logged in, and out again, until it is closed', async () => {
      // Arrange
      const { harnesses, logins } = fakeHarnesses(daos.db);
      logins.codex.hasCredentials = false;
      harnesses.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(statusesOf(harnesses)).toEqual(['ready', 'not_set_up']);

      // Act and assert
      logins.codex.hasCredentials = true;
      await vi.advanceTimersByTimeAsync(LOGIN_WATCH_MS);
      expect(statusesOf(harnesses)).toEqual(['ready', 'ready']);
      logins.codex.hasCredentials = false;
      await vi.advanceTimersByTimeAsync(LOGIN_WATCH_MS);
      expect(statusesOf(harnesses)).toEqual(['ready', 'not_set_up']);
      harnesses.close();
      logins.codex.hasCredentials = true;
      await vi.advanceTimersByTimeAsync(LOGIN_WATCH_MS);
      expect(statusesOf(harnesses)).toEqual(['ready', 'not_set_up']);
    });

    it('tries one that did not work again after a while, and leaves one that works alone', async () => {
      // Arrange
      const { harnesses, logins } = fakeHarnesses(daos.db);
      logins.codex.check = 'unverified';
      harnesses.start();
      await vi.advanceTimersByTimeAsync(LOGIN_WATCH_MS);
      expect(harnesses.has('codex')).toBe(true);

      // Act
      logins.codex.check = 'ready';
      await vi.advanceTimersByTimeAsync(LOGIN_RETRY_MS);

      // Assert
      expect(statusesOf(harnesses)).toEqual(['ready', 'ready']);
      expect([logins.claude.checks, logins.codex.checks]).toEqual([1, 2]);
      harnesses.close();
    });

    it('takes a check that throws for a login that could not be tried', async () => {
      const { harness } = fakeHarness();
      const broken = { ...harness, checkLogin: () => Promise.reject(new Error('no such program')) };
      const available = { harnesses: new Map([['claude', broken]] as const), defaultHarness: undefined, defaultModels: DEFAULT_MODELS };
      const harnesses = new HarnessService(daos.db, available, noMcpAccess);

      await harnesses.check();

      expect(statusesOf(harnesses)).toEqual(['unverified']);
    });

    it('has new threads on a harness that can run, and on the one that was picked once it can', async () => {
      // Arrange
      const { harnesses, logins } = fakeHarnesses(daos.db);
      harnesses.change('claude', { isDefault: true });
      logins.claude.check = 'refused';

      // Act and assert
      await harnesses.check();
      expect(harnesses.defaultHarness).toBe('codex');
      logins.codex.hasCredentials = false;
      await harnesses.check();
      expect(harnesses.defaultHarness).toBe('claude');
      logins.codex.hasCredentials = true;
      logins.claude.check = 'ready';
      await harnesses.check();
      expect(harnesses.defaultHarness).toBe('claude');
    });
  });
});
