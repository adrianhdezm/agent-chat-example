import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AnyActorRef, createActor, setup } from 'xstate';

import { createHarnessMachine } from '../../../../src/harness/actors/harness.actor.ts';
import { sessionFor } from '../../../../src/harness/actors/harness.utils.ts';
import type { HarnessEvent, ResumeState, SessionStart } from '../../../../src/harness/harness.interface.ts';
import { PendingWork } from '../../../../src/platform/lib/pending-work.ts';
import { DEFAULT_MODELS, noMcpAccess } from '../../../utils/fake-harness.ts';
import { type RealHarness, realClaude, realCodex } from '../../../utils/real-harnesses.ts';

/** A harness actor on a real harness, under a parent that keeps what the harness passes on. */
function run(subject: RealHarness, folder: string, resumeFrom?: ResumeState) {
  const harnessMachine = createHarnessMachine({
    session: sessionFor({
      harnesses: new Map([[subject.id, subject.harness(folder)]]),
      closing: new PendingWork(),
      openMcpAccess: noMcpAccess,
      onFailure: () => undefined
    })
  });
  const start: SessionStart = {
    threadId: 'thread-1',
    harnessId: subject.id,
    profile: { model: DEFAULT_MODELS[subject.id], effort: null, instructions: 'Be brief.', skills: [], mcpServers: [] },
    cwd: folder,
    ...(resumeFrom === undefined ? {} : { resumeFrom })
  };
  const events: HarnessEvent[] = [];
  const parent = setup({ actors: { harness: harnessMachine } }).createMachine({
    invoke: { id: 'harness', src: 'harness', input: ({ self }) => ({ start, parent: self }) },
    on: { '*': { actions: ({ event }) => events.push(event as HarnessEvent) } }
  });
  const actor = createActor(parent).start();
  const harness: AnyActorRef | undefined = actor.getSnapshot().children.harness;
  if (!harness) {
    throw new Error('no harness');
  }
  const count = (type: HarnessEvent['type']) => events.filter((event) => event.type === type).length;
  const until = (check: () => void) => vi.waitFor(check, { timeout: 8000 });
  return {
    prompt: () => {
      harness.send({ type: 'prompt', content: 'hang' });
    },
    interrupt: () => {
      harness.send({ type: 'interrupt' });
    },
    stop: () => {
      actor.stop();
    },
    outcomes: () => events.flatMap((event) => (event.type === 'turn_ended' ? [event.turn.outcome] : [])),
    resumeState: () => events.findLast((event) => event.type === 'session_resumable')?.state,
    hasReset: () => count('session_reset') > 0,
    turnsStarted: (expected: number) =>
      until(() => {
        expect(count('turn_started')).toBe(expected);
      }),
    turnsEnded: (expected: number) =>
      until(() => {
        expect(count('turn_ended')).toBe(expected);
      })
  };
}

/** Long enough for a stop kept for the next turn to have ended it, as it would as soon as the turn began. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

/**
 * What the harness machine adds to any harness's session: both SDKs refuse to stop a turn that has not begun, so the machine keeps a
 * stop asked for until the turn begins. What the sessions do themselves is in harness-session.test.ts.
 */
describe('harness.actor', { timeout: 30_000 }, () => {
  describe.each([realClaude(), realCodex()])('on $name', (subject) => {
    let folder: string;

    beforeEach(async () => {
      folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'harness-actor-test-')));
      await subject.setUp(folder);
    });
    afterEach(async () => {
      await subject.tearDown();
      // An agent can still be writing to its home as it ends.
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    });

    it('does nothing with a stop asked for without a turn, and lets the next turn run', async () => {
      // Arrange
      const harness = run(subject, folder);

      // Act
      harness.interrupt();
      harness.prompt();
      await harness.turnsStarted(1);
      await settle();
      harness.stop();

      // Assert
      expect(harness.outcomes()).toEqual([]);
    });

    it('ends a turn that was asked to stop before it began as stopped, in a new session and in one that has had a turn', async () => {
      // Arrange
      const harness = run(subject, folder);

      // Act
      harness.prompt();
      harness.interrupt();
      await harness.turnsEnded(1);
      harness.prompt();
      harness.interrupt();
      await harness.turnsEnded(2);
      harness.stop();

      // Assert
      expect(harness.outcomes()).toEqual(['stopped', 'stopped']);
    });

    it('lets the turn after one that was stopped before it began run', async () => {
      // Arrange
      const harness = run(subject, folder);
      harness.prompt();
      harness.interrupt();
      await harness.turnsEnded(1);

      // Act
      harness.prompt();
      await harness.turnsStarted(2);
      await settle();
      harness.stop();

      // Assert
      expect(harness.outcomes()).toEqual(['stopped']);
    });

    it('ends a turn that was asked to stop before it began as stopped in a session that continues another', async () => {
      // Arrange
      const first = run(subject, folder);
      first.prompt();
      first.interrupt();
      await first.turnsEnded(1);
      first.stop();

      // Act
      const continued = run(subject, folder, first.resumeState());
      continued.prompt();
      continued.interrupt();
      await continued.turnsEnded(1);
      continued.stop();

      // Assert
      expect(continued.outcomes()).toEqual(['stopped']);
      expect(continued.hasReset()).toBe(false);
    });
  });
});
