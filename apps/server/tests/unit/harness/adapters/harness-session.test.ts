import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentProfile, HarnessEvent, HarnessSession } from '../../../../src/harness/harness.interface.ts';
import { DEFAULT_MODELS } from '../../../utils/fake-harness.ts';
import { realClaude, realCodex } from '../../../utils/real-harnesses.ts';

const profile: Omit<AgentProfile, 'model'> = { effort: null, instructions: 'Be brief.', skills: [], mcpServers: [] };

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
 * What every harness's session does, whatever runs it: what the harness machine counts on. A stop is only asked of a session for a
 * turn that has begun; one asked for sooner is the machine's to hold back, in harness.actor.test.ts.
 */
describe('harness session', { timeout: 30_000 }, () => {
  describe.each([realClaude(), realCodex()])('on $name', (subject) => {
    let folder: string;
    const start = () => subject.harness(folder).start({ cwd: folder, profile: { ...profile, model: DEFAULT_MODELS[subject.id] } });

    beforeEach(async () => {
      folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'harness-test-')));
      await subject.setUp(folder);
    });
    afterEach(async () => {
      await subject.tearDown();
      // An agent can still be writing to its home as it ends.
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    });

    it('ends a turn under way as stopped, and lets the next turn run', async () => {
      // Arrange
      const session = start();
      const { outcomes, turnsEnded, turnsStarted } = follow(session);
      session.prompt('hang');
      await turnsStarted(1);

      // Act
      await session.interrupt();
      await turnsEnded(1);
      session.prompt('hang');
      await turnsStarted(2);
      // A stop kept for the next turn would end it as soon as it began.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await session.close();

      // Assert
      expect(outcomes).toEqual(['stopped']);
    });

    it('ends its events, without an error, when it is closed during a turn', async () => {
      // Arrange
      const session = start();
      const { ending, ended, turnsStarted } = follow(session);
      session.prompt('hang');
      await turnsStarted(1);

      // Act
      await session.close();
      await ended();

      // Assert
      expect(ending.error).toBeUndefined();
    });
  });
});
