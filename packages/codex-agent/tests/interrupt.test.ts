import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AsyncQueue } from '../src/async-queue.ts';
import { CodexRpcError, query } from '../src/index.ts';
import { FAKE_CODEX, readLog, start } from './utils/fake-query.ts';

describe('query, interrupted', () => {
  let folder: string;
  let log: string;
  const entries = () => readLog(log);
  const requests = (method: string) => entries().filter((entry) => entry.method === method);

  beforeEach(() => {
    folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'codex-agent-test-')));
    log = path.join(folder, 'log.jsonl');
    vi.stubEnv('FAKE_CODEX_LOG', log);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });

  it('ends a turn it is asked to stop as interrupted, and goes on with the next message', async () => {
    // Arrange
    const { prompt, running, events, done, turnsEnded } = start(folder);
    prompt.push('hang');
    await vi.waitFor(() => {
      expect(events.map(({ method }) => method)).toContain('turn/started');
    });

    // Act
    await running.interrupt();
    await turnsEnded(1);
    prompt.push('next');
    await turnsEnded(2);
    prompt.close();
    await done;

    // Assert
    const statuses = events.flatMap((event) => (event.method === 'turn/completed' ? [event.params.turn.status] : []));
    expect(statuses).toEqual(['interrupted', 'completed']);
    expect(entries().filter(({ kind }) => kind === 'process')).toHaveLength(1);
  });

  it('stops a turn that was asked to stop while Codex had not yet answered its start', async () => {
    const { prompt, running, events, done, turnsEnded } = start(folder);

    prompt.push('hang, slow start');
    await vi.waitFor(() => {
      expect(requests('turn/start')).toHaveLength(1);
    });
    await running.interrupt();
    await turnsEnded(1);
    prompt.close();
    await done;

    expect(requests('turn/interrupt')).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ method: 'turn/completed', params: { turn: { status: 'interrupted' } } });
  });

  it.each([
    ['before Codex has started', 'hang'],
    ['after its start was answered, and before it has begun', 'hang, late']
  ])('stops a turn that was asked to stop %s, and only that one', async (_case, message) => {
    const { prompt, running, events, done, turnsEnded } = start(folder);

    prompt.push(message);
    prompt.push('next');
    const interrupted = await running.interrupt();
    await turnsEnded(2);
    prompt.close();
    await done;

    const statuses = events.flatMap((event) => (event.method === 'turn/completed' ? [event.params.turn.status] : []));
    expect(interrupted).toEqual({ commandErrors: [] });
    expect(statuses).toEqual(['interrupted', 'completed']);
    expect(requests('turn/interrupt')).toHaveLength(1);
  });

  it('stops nothing when there is no turn to stop, and answers the next message', async () => {
    const { prompt, running, events, done, turnsEnded } = start(folder);

    await running.interrupt();
    prompt.push('one');
    await turnsEnded(1);
    await running.interrupt();
    prompt.push('two');
    prompt.close();
    await done;

    const statuses = events.flatMap((event) => (event.method === 'turn/completed' ? [event.params.turn.status] : []));
    expect(statuses).toEqual(['completed', 'completed']);
    expect(requests('turn/interrupt')).toEqual([]);
  });

  it('leaves the next turn alone when the one it was to stop has ended, and that was not read yet', async () => {
    // Arrange
    const prompt = new AsyncQueue<string>();
    const running = query({ prompt, options: { cwd: folder, codexPath: FAKE_CODEX } });
    prompt.push('one');
    prompt.push('two, late');
    prompt.close();
    const statuses: string[] = [];

    // Act
    for await (const event of running) {
      if (event.method === 'turn/started' && statuses.length === 0) {
        // Long enough for the first turn to end, and the second to be asked for.
        await vi.waitFor(() => {
          expect(requests('turn/start')).toHaveLength(2);
        });
        await running.interrupt();
      }
      if (event.method === 'turn/completed') {
        statuses.push(event.params.turn.status);
      }
    }

    // Assert
    expect(statuses).toEqual(['completed', 'completed']);
  });

  it('settles an interrupt that waits for a turn when the query is closed, and one that comes after', async () => {
    const { prompt, running, done } = start(folder);
    prompt.push('hang, slow start');
    const waiting = running.interrupt();
    await vi.waitFor(() => {
      expect(requests('turn/start')).toHaveLength(1);
    });

    await running.close();

    await expect(waiting).resolves.toEqual({ commandErrors: [] });
    await expect(running.interrupt()).resolves.toEqual({ commandErrors: [] });
    await done;
  });

  it('ends the command a stopped turn runs, and leaves one that an earlier turn left running', async () => {
    // Arrange
    const { prompt, running, events, done, turnsEnded } = start(folder);
    const commandsIn = (method: 'item/started' | 'item/completed') =>
      events.flatMap((event) => (event.method === method && event.params.item.type === 'commandExecution' ? [event.params.item.id] : []));
    prompt.push('leave sleep');
    await turnsEnded(1);
    prompt.push('hang on sleep');
    await vi.waitFor(() => {
      expect(commandsIn('item/started')).toHaveLength(2);
    });

    // Act
    const interrupted = await running.interrupt();
    await vi.waitFor(() => {
      expect(commandsIn('item/completed')).toHaveLength(1);
    });
    prompt.close();
    await done;

    // Assert
    expect(interrupted).toEqual({ commandErrors: [] });
    expect(commandsIn('item/completed')).toEqual(commandsIn('item/started').slice(1));
    expect(requests('thread/backgroundTerminals/terminate')).toHaveLength(1);
  });

  it('says which commands of a stopped turn it could not end, and goes on', async () => {
    // Arrange
    const { prompt, running, events, done, turnsEnded } = start(folder);
    prompt.push('hang on stubborn sleep');
    await vi.waitFor(() => {
      expect(events.map(({ method }) => method)).toContain('item/started');
    });

    // Act
    const interrupted = await running.interrupt();
    prompt.push('next');
    await turnsEnded(2);
    prompt.close();
    await done;

    // Assert
    expect(interrupted.commandErrors).toMatchObject([{ method: 'thread/backgroundTerminals/terminate' }]);
    expect(interrupted.commandErrors[0]).toBeInstanceOf(CodexRpcError);
  });
});
