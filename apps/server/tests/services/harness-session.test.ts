import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentProfile, HarnessEvent, HarnessSession } from '../../src/models/harness.model.ts';
import { ClaudeHarnessService } from '../../src/services/claude-harness.service.ts';
import { CodexHarnessService } from '../../src/services/codex-harness.service.ts';

const profile: AgentProfile = { model: null, instructions: 'Be brief.' };

const FAKE_CODEX = fileURLToPath(import.meta.resolve('@cortex/codex-agent/fake-codex'));

/** A harness as these tests run it, with a model that does not answer: each turn goes on until it is stopped. */
interface Subject {
  readonly name: string;
  setUp(folder: string): Promise<void>;
  tearDown(): Promise<void>;
  start(folder: string): HarnessSession;
}

/** The real Claude Agent SDK, against a model that takes the request and never answers. */
function claude(): Subject {
  const model = createServer(() => undefined);
  return {
    name: 'Claude',
    async setUp(folder) {
      await new Promise<void>((resolve) => model.listen(0, '127.0.0.1', resolve));
      const at = model.address();
      // Nothing of a Claude Code that runs the tests: it would take itself for a part of it.
      for (const name of Object.keys(process.env).filter((name) => name.startsWith('CLAUDE'))) {
        vi.stubEnv(name, undefined);
      }
      vi.stubEnv('ANTHROPIC_AUTH_TOKEN', undefined);
      vi.stubEnv('ANTHROPIC_API_KEY', 'not-a-key');
      vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${typeof at === 'object' && at ? String(at.port) : ''}`);
      vi.stubEnv('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', '1');
      // The harness sets it: this has it put back.
      vi.stubEnv('CLAUDE_CONFIG_DIR', path.join(folder, 'home'));
    },
    async tearDown() {
      model.closeAllConnections();
      await new Promise((resolve) => model.close(resolve));
    },
    start: (folder) => new ClaudeHarnessService(path.join(folder, 'home'), { privatePaths: [] }).start({ cwd: folder, profile })
  };
}

/** `@cortex/codex-agent` and its fake `codex app-server`, which holds a turn whose message says `hang` until it is stopped. */
function codex(): Subject {
  return {
    name: 'Codex',
    setUp: () => Promise.resolve(),
    tearDown: () => Promise.resolve(),
    start: (folder) => new CodexHarnessService(path.join(folder, 'codex-home'), { codexPath: FAKE_CODEX }).start({ cwd: folder, profile })
  };
}

/** Reads a session to its end, keeping how each turn ended and whether its events ended with an error. */
function follow(session: HarnessSession) {
  const events: HarnessEvent[] = [];
  const outcomes: string[] = [];
  const ending: { isEnded: boolean; error?: unknown } = { isEnded: false };
  void (async () => {
    try {
      for await (const event of session.events) {
        events.push(event);
        if (event.type === 'turn_ended') {
          outcomes.push(event.turn.outcome);
        }
      }
    } catch (err) {
      ending.error = err;
    }
    ending.isEnded = true;
  })();
  const until = (check: () => void) => vi.waitFor(check, { timeout: 8000 });
  return {
    outcomes,
    ending,
    turnsStarted: (count: number) =>
      until(() => {
        expect(events.filter(({ type }) => type === 'turn_started')).toHaveLength(count);
      }),
    turnsEnded: (count: number) =>
      until(() => {
        expect(outcomes).toHaveLength(count);
      }),
    ended: () =>
      until(() => {
        expect(ending.isEnded).toBe(true);
      })
  };
}

/**
 * What every harness's session does, whatever runs it: what a live thread may count on. Claude and Codex each tell a turn that has
 * begun apart from one that was only asked for, and refuse to stop the second; a session stops it all the same.
 */
describe('harness session', { timeout: 30_000 }, () => {
  describe.each([claude(), codex()])('on $name', (subject) => {
    let folder: string;

    beforeEach(async () => {
      folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'harness-test-')));
      await subject.setUp(folder);
    });
    afterEach(async () => {
      vi.unstubAllEnvs();
      await subject.tearDown();
      // An agent can still be writing to its home as it ends.
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    });

    it('settles a stop asked for without a turn, and keeps it from the next turn', async () => {
      // Arrange
      const session = subject.start(folder);
      const { outcomes, turnsStarted } = follow(session);

      // Act
      await session.interrupt();
      session.prompt('hang');
      await turnsStarted(1);
      // A stop kept for the next turn would end it as soon as it began.
      await new Promise((resolve) => setTimeout(resolve, 300));
      session.close();

      // Assert
      expect(outcomes).toEqual([]);
    });

    it('ends a turn under way as stopped', async () => {
      // Arrange
      const session = subject.start(folder);
      const { outcomes, turnsStarted, turnsEnded } = follow(session);
      session.prompt('hang');
      await turnsStarted(1);

      // Act
      await session.interrupt();
      await turnsEnded(1);
      session.close();

      // Assert
      expect(outcomes).toEqual(['stopped']);
    });

    it('ends a turn that was asked to stop before it began as stopped, in a new session and in one that has had a turn', async () => {
      // Arrange
      const session = subject.start(folder);
      const { outcomes, turnsEnded } = follow(session);

      // Act
      session.prompt('hang');
      await session.interrupt();
      await turnsEnded(1);
      session.prompt('hang');
      await session.interrupt();
      await turnsEnded(2);
      session.close();

      // Assert
      expect(outcomes).toEqual(['stopped', 'stopped']);
    });

    it('lets the turn after one that was stopped before it began run', async () => {
      // Arrange
      const session = subject.start(folder);
      const { outcomes, turnsEnded, turnsStarted } = follow(session);
      session.prompt('hang');
      await session.interrupt();
      await turnsEnded(1);

      // Act
      session.prompt('hang');
      await turnsStarted(2);
      // A stop kept for the next turn would end it as soon as it began.
      await new Promise((resolve) => setTimeout(resolve, 300));
      session.close();

      // Assert
      expect(outcomes).toEqual(['stopped']);
    });

    it('settles a stop that waits for its turn to begin when it is closed', async () => {
      const session = subject.start(folder);
      follow(session);

      session.prompt('hang');
      const waiting = session.interrupt();
      session.close();

      await expect(waiting).resolves.toBeUndefined();
    });

    it('ends its events, without an error, when it is closed during a turn', async () => {
      // Arrange
      const session = subject.start(folder);
      const { ending, ended, turnsStarted } = follow(session);
      session.prompt('hang');
      await turnsStarted(1);

      // Act
      session.close();
      await ended();

      // Assert
      expect(ending.error).toBeUndefined();
    });
  });
});
