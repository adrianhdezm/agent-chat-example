import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AsyncQueue } from '../src/async-queue.ts';
import {
  type CodexEvent,
  CodexExitError,
  CodexRpcError,
  type Query,
  type QueryOptions,
  type ResumeFailure,
  findCodex,
  query
} from '../src/index.ts';

const FAKE_CODEX = path.resolve(import.meta.dirname, '../testing/fake-codex');

interface LogEntry {
  kind: 'process' | 'request' | 'answer';
  pid?: number;
  args?: string[];
  cwd?: string;
  home?: string;
  project?: string;
  codexKey?: string;
  method?: string;
  params?: Record<string, unknown>;
  answer?: unknown;
}

/** A query of the fake Codex, its messages, and every event it gives, kept as they come. */
function start(folder: string, options: Partial<QueryOptions> = {}) {
  const prompt = new AsyncQueue<string>();
  const running: Query = query({ prompt, options: { cwd: folder, codexPath: FAKE_CODEX, ...options } });
  const events: CodexEvent[] = [];
  const done = (async () => {
    for await (const event of running) {
      events.push(event);
    }
  })();
  const turnsEnded = (count: number) =>
    vi.waitFor(
      () => {
        expect(events.filter(({ method }) => method === 'turn/completed')).toHaveLength(count);
      },
      { timeout: 5000 }
    );
  return { prompt, running, events, done, turnsEnded };
}

describe('query', () => {
  let folder: string;
  let log: string;
  const entries = (): LogEntry[] =>
    existsSync(log)
      ? readFileSync(log, 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as LogEntry)
      : [];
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

  it('starts a thread in the folder with the settings given, and streams each reply as it is written', async () => {
    // Arrange
    const { prompt, events, done, turnsEnded } = start(folder, { model: 'gpt-x', developerInstructions: 'Be brief.' });

    // Act
    prompt.push('hi');
    await turnsEnded(1);
    prompt.close();
    await done;

    // Assert
    expect(requests('thread/start')[0]?.params).toEqual({
      cwd: folder,
      model: 'gpt-x',
      developerInstructions: 'Be brief.',
      approvalPolicy: 'never'
    });
    const threadId = events[0]?.method === 'query/started' ? events[0].params.thread.id : undefined;
    expect(threadId).toMatch(/^thread-/);
    expect(events.map(({ method }) => method).filter((method) => method !== 'thread/started')).toEqual([
      'query/started',
      'turn/started',
      'item/started',
      'item/agentMessage/delta',
      'item/agentMessage/delta',
      'item/completed',
      'thread/tokenUsage/updated',
      'turn/completed'
    ]);
    const deltas = events.flatMap((event) => (event.method === 'item/agentMessage/delta' ? [event.params.delta] : []));
    expect(deltas.join('')).toBe('You said: hi');
  });

  it('runs each message as a turn of one thread, in one process, each once the turn before has ended', async () => {
    // Arrange
    const { prompt, running, events, done, turnsEnded } = start(folder);
    prompt.push('hang');
    prompt.push('next');
    await vi.waitFor(() => {
      expect(events.map(({ method }) => method)).toContain('turn/started');
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const whileHanging = requests('turn/start').length;

    // Act
    await running.interrupt();
    await turnsEnded(2);
    prompt.close();
    await done;

    // Assert
    expect(whileHanging).toBe(1);
    expect(requests('turn/start').map(({ params }) => params?.threadId)).toEqual([
      expect.any(String),
      requests('turn/start')[0]?.params?.threadId
    ]);
    expect(requests('turn/start')[1]?.params).toMatchObject({ input: [{ type: 'text', text: 'next', text_elements: [] }] });
    expect(entries().filter(({ kind }) => kind === 'process')).toHaveLength(1);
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

  it('ends once its messages have, after the last turn', async () => {
    const { prompt, events, done } = start(folder);

    prompt.push('one');
    prompt.push('two');
    prompt.close();
    await done;

    expect(events.filter(({ method }) => method === 'turn/completed')).toHaveLength(2);
  });

  it('continues the thread it is asked to resume, with the same settings', async () => {
    const { prompt, events, done } = start(folder, { resume: 'thread-kept', model: 'gpt-x' });

    prompt.push('hi');
    prompt.close();
    await done;

    expect(requests('thread/resume')[0]?.params).toMatchObject({ threadId: 'thread-kept', model: 'gpt-x', excludeTurns: true });
    expect(requests('thread/start')).toHaveLength(0);
    expect(events[0]).toMatchObject({
      method: 'query/started',
      params: { thread: { id: 'thread-kept' }, resumeError: null, resumeFailure: null }
    });
  });

  it('names the model provider it is given to start and to resume with', async () => {
    const started = start(folder, { modelProvider: 'gateway' });
    started.prompt.close();
    await started.done;
    const resumed = start(folder, { modelProvider: 'gateway', resume: 'thread-kept' });
    resumed.prompt.close();
    await resumed.done;

    expect(requests('thread/start')[0]?.params).toMatchObject({ modelProvider: 'gateway' });
    expect(requests('thread/resume')[0]?.params).toMatchObject({ modelProvider: 'gateway' });
  });

  it.each<[string, string, Partial<QueryOptions>, ResumeFailure]>([
    ['Codex no longer has', 'gone-1', {}, 'threadNotFound'],
    ['was made with another provider', 'moved-1', { modelProvider: 'gateway' }, 'providerChanged'],
    ['is of a provider no longer configured', 'stranded-1', {}, 'providerGone']
  ])('starts a new thread in place of one that %s, when told to, and says why', async (_case, resume, options, failure) => {
    const { prompt, events, done } = start(folder, { ...options, resume, startNewIfResumeFails: [failure] });

    prompt.push('hi');
    prompt.close();
    await done;

    const [started] = events;
    expect(started?.method === 'query/started' && started.params.thread.id).toMatch(/^thread-/);
    expect(started).toMatchObject({ params: { resumeFailure: failure, resumeError: { method: 'thread/resume', code: -32600 } } });
    expect(started?.method === 'query/started' && started.params.resumeError).toBeInstanceOf(CodexRpcError);
  });

  it('fails with the error when the thread to resume cannot be for a reason it was not told of', async () => {
    const { done } = start(folder, { resume: 'moved-1', modelProvider: 'gateway', startNewIfResumeFails: ['threadNotFound'] });

    await expect(done).rejects.toThrow(CodexRpcError);
    await expect(done).rejects.toThrow("Cannot change this thread's model provider");
  });

  it('logs in with the key it is given, which it keeps out of the environment and off the disk', async () => {
    const { prompt, done } = start(folder, {
      apiKey: 'sk-test',
      env: { PATH: process.env.PATH ?? '', FAKE_CODEX_LOG: log, CODEX_API_KEY: '' }
    });

    prompt.close();
    await done;

    const [launched] = entries();
    expect(launched?.args).toEqual(['app-server', '-c', 'cli_auth_credentials_store="ephemeral"']);
    expect(launched?.codexKey).toBe('');
    expect(requests('account/login/start')[0]?.params).toEqual({ type: 'apiKey', apiKey: 'sk-test' });
    expect(entries().map(({ method }) => method)).toEqual([undefined, 'initialize', 'initialized', 'account/login/start', 'thread/start']);
  });

  it('gives Codex the settings as overrides, the raw ones after, and only the environment it is given', async () => {
    vi.stubEnv('FAKE_CODEX_PROJECT', 'the machine’s');
    const config = { model_providers: { gateway: { name: 'Local proxy', supports_websockets: false } }, features: { apps: false } };
    const { prompt, done } = start(folder, {
      config,
      configOverrides: ['web_search="live"'],
      env: { PATH: process.env.PATH ?? '', FAKE_CODEX_LOG: log, FAKE_CODEX_PROJECT: 'ABC', CODEX_HOME: '/codex/home' }
    });

    prompt.close();
    await done;

    expect(entries()[0]).toMatchObject({
      args: [
        'app-server',
        '-c',
        'model_providers.gateway.name="Local proxy"',
        '-c',
        'model_providers.gateway.supports_websockets=false',
        '-c',
        'features.apps=false',
        '-c',
        'web_search="live"'
      ],
      cwd: folder,
      home: '/codex/home',
      project: 'ABC'
    });
  });

  it('passes on a failed turn with the retries before it, and goes on', async () => {
    const { prompt, events, done } = start(folder);

    prompt.push('fail');
    prompt.push('next');
    prompt.close();
    await done;

    expect(events.find(({ method }) => method === 'error')).toMatchObject({ params: { willRetry: true } });
    const statuses = events.flatMap((event) => (event.method === 'turn/completed' ? [event.params.turn.status] : []));
    expect(statuses).toEqual(['failed', 'completed']);
  });

  it('refuses the app server’s own requests, such as approvals, so that none waits for good', async () => {
    const { prompt, done } = start(folder);

    prompt.push('approve, then run ls');
    prompt.close();
    await done;

    expect(entries().find(({ kind }) => kind === 'answer')?.answer).toMatchObject({ code: -32601 });
  });

  it('fails with what Codex wrote when its process ends unasked', async () => {
    const { prompt, done } = start(folder);

    prompt.push('crash');

    await expect(done).rejects.toThrow(CodexExitError);
    await expect(done).rejects.toMatchObject({ stderr: 'the fake crashed\n', message: 'Codex ended with code 3' });
  });

  it('ends at once when closed, mid-turn, and ends the process', async () => {
    // Arrange
    const { prompt, running, events, done } = start(folder);
    prompt.push('hang');
    await vi.waitFor(() => {
      expect(events.map(({ method }) => method)).toContain('turn/started');
    });

    // Act
    void running.close();

    // Assert
    await expect(done).resolves.toBeUndefined();
    expect(events.map(({ method }) => method)).not.toContain('turn/completed');
  });

  it('ends only once its process has, when closed and when done', async () => {
    // Arrange
    const isRunning = (pid: number | undefined): boolean => {
      try {
        return pid !== undefined && process.kill(pid, 0);
      } catch {
        return false;
      }
    };
    const pids = () => entries().flatMap(({ kind, pid }) => (kind === 'process' ? [pid] : []));
    const closed = start(folder);
    closed.prompt.push('hang');
    await vi.waitFor(() => {
      expect(closed.events.map(({ method }) => method)).toContain('turn/started');
    });
    const done = start(folder);
    done.prompt.push('hi');
    done.prompt.close();

    // Act
    await closed.running.close();
    await done.done;

    // Assert
    expect(pids()).toHaveLength(2);
    expect(pids().filter(isRunning)).toEqual([]);
  });

  it('ends without an error when closed while it starts', async () => {
    const prompt = new AsyncQueue<string>();
    const running = query({ prompt, options: { cwd: folder, codexPath: FAKE_CODEX } });

    // Asks for the first event, which waits for the process and the thread to start, and is closed meanwhile.
    const first = running.next();
    void running.close();

    await expect(first).resolves.toEqual({ done: true, value: undefined });
  });

  it('starts nothing when closed before it is read', async () => {
    const prompt = new AsyncQueue<string>();
    const running = query({ prompt, options: { cwd: folder, codexPath: FAKE_CODEX } });

    await running.close();
    const first = await running.next();

    expect(first.done).toBe(true);
    expect(entries()).toEqual([]);
  });

  it('finds the codex that @openai/codex installed for this machine', () => {
    const { executablePath } = findCodex();

    expect(existsSync(executablePath)).toBe(true);
  });
});
