import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { HarnessEvent, HarnessSession, ResumeState } from '../../src/models/harness.model.ts';
import { ClaudeHarnessService } from '../../src/services/claude-harness.service.ts';

const profile = { model: null, instructions: 'Be brief.' };

/** Reads a session, keeping how each of its turns ended and what continues it. */
function follow(session: HarnessSession) {
  const outcomes: string[] = [];
  const events: HarnessEvent[] = [];
  let state: ResumeState | undefined;
  void (async () => {
    for await (const event of session.events) {
      events.push(event);
      if (event.type === 'turn_ended') {
        outcomes.push(event.turn.outcome);
      } else if (event.type === 'session_resumable') {
        ({ state } = event);
      }
    }
  })();
  const turnsEnded = (count: number) =>
    vi.waitFor(
      () => {
        expect(outcomes).toHaveLength(count);
      },
      { timeout: 8000 }
    );
  return { events, outcomes, turnsEnded, state: () => state };
}

/** The real Claude Agent SDK, with a model that never answers: a turn ends only when it is stopped. */
describe('claude-harness.service, with the real SDK', { timeout: 30_000 }, () => {
  let folder: string;
  const model = createServer(() => undefined);
  const start = (resumeFrom?: ResumeState) =>
    new ClaudeHarnessService(path.join(folder, 'home'), { privatePaths: [] }).start({
      cwd: folder,
      profile,
      ...(resumeFrom === undefined ? {} : { resumeFrom })
    });

  beforeEach(async () => {
    folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'claude-test-')));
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
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    model.closeAllConnections();
    await new Promise((resolve) => model.close(resolve));
    // Claude can still be writing to its home as it ends.
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  it('stops a turn that was asked to stop before it began: in a new session, in one under way, and in one that continues', async () => {
    // Arrange
    const session = start();
    const first = follow(session);

    // Act
    session.prompt('one');
    await session.interrupt();
    await first.turnsEnded(1);
    session.prompt('two');
    await session.interrupt();
    await first.turnsEnded(2);
    session.close();
    const continued = start(first.state());
    const second = follow(continued);
    continued.prompt('three');
    await continued.interrupt();
    await second.turnsEnded(1);
    continued.close();

    // Assert
    expect(first.outcomes).toEqual(['stopped', 'stopped']);
    expect(second.outcomes).toEqual(['stopped']);
    expect(second.events.map(({ type }) => type)).not.toContain('session_reset');
  });

  it('stops nothing without a turn, and settles an interrupt that waits for one when it is closed', async () => {
    const session = start();
    follow(session);

    await session.interrupt();
    session.prompt('one');
    const waiting = session.interrupt();
    session.close();

    await expect(waiting).resolves.toBeUndefined();
  });
});
