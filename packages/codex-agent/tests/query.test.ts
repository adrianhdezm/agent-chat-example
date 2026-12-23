import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AsyncQueue } from '../src/async-queue.ts';
import { CodexExitError, CodexRpcError, type QueryOptions, type ResumeFailure, findCodex, query } from '../src/index.ts';
import { FAKE_CODEX, readLog, start } from './utils/fake-query.ts';

const WITH_GATEWAY = { apiKey: 'sk-test', gateway: { baseUrl: 'http://localhost:9000/openai/v1', name: 'Local proxy' } };

describe('query', () => {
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
      modelProvider: 'openai',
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

  it('runs a message that comes between turns as a turn of the same thread, in one process', async () => {
    // Arrange
    const { prompt, done, turnsEnded } = start(folder);
    prompt.push('one');
    await turnsEnded(1);

    // Act
    prompt.push('next');
    await turnsEnded(2);
    prompt.close();
    await done;

    // Assert
    expect(requests('turn/start').map(({ params }) => params?.threadId)).toEqual([
      expect.any(String),
      requests('turn/start')[0]?.params?.threadId
    ]);
    expect(requests('turn/start')[1]?.params).toMatchObject({ input: [{ type: 'text', text: 'next', text_elements: [] }] });
    expect(requests('turn/steer')).toEqual([]);
    expect(entries().filter(({ kind }) => kind === 'process')).toHaveLength(1);
  });

  it('gives a message that comes during a turn to that turn, and starts none for it', async () => {
    // Arrange
    const { prompt, running, events, done, turnsEnded } = start(folder);
    prompt.push('hang');
    await vi.waitFor(() => {
      expect(events.map(({ method }) => method)).toContain('turn/started');
    });

    // Act
    prompt.push('next');
    await vi.waitFor(() => {
      expect(events.filter(({ method }) => method === 'item/completed')).toHaveLength(1);
    });
    await running.interrupt();
    await turnsEnded(1);
    prompt.close();
    await done;

    // Assert
    const turn = events.flatMap((event) => (event.method === 'turn/started' ? [event.params.turn.id] : []));
    expect(requests('turn/start')).toHaveLength(1);
    expect(requests('turn/steer').map(({ params }) => params)).toEqual([
      {
        threadId: requests('turn/start')[0]?.params?.threadId,
        input: [{ type: 'text', text: 'next', text_elements: [] }],
        expectedTurnId: turn[0]
      }
    ]);
    expect(events.filter(({ method }) => method === 'turn/completed')).toHaveLength(1);
  });

  it('starts a turn with a message that the turn under way did not take, as it ended meanwhile', async () => {
    // Arrange
    const { prompt, events, done, turnsEnded } = start(folder);
    prompt.push('hang, ends when steered');
    await vi.waitFor(() => {
      expect(events.map(({ method }) => method)).toContain('turn/started');
    });

    // Act
    prompt.push('next');
    await turnsEnded(2);
    prompt.close();
    await done;

    // Assert
    expect(requests('turn/steer')).toHaveLength(1);
    expect(requests('turn/start').map(({ params }) => params?.input)).toEqual([
      [{ type: 'text', text: 'hang, ends when steered', text_elements: [] }],
      [{ type: 'text', text: 'next', text_elements: [] }]
    ]);
  });

  it('ends once its messages have, after the last turn', async () => {
    const { prompt, events, done, turnsEnded } = start(folder);

    prompt.push('one');
    await turnsEnded(1);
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

  it('goes on from a turn of the thread to resume, in a fork of it that ends there', async () => {
    const { prompt, events, done } = start(folder, { resume: 'thread-kept', resumeSessionAt: 'turn-2', model: 'gpt-x' });

    prompt.push('hi');
    prompt.close();
    await done;

    const [fork] = requests('thread/fork');
    expect(fork?.params).toMatchObject({ threadId: 'thread-kept', lastTurnId: 'turn-2', model: 'gpt-x', modelProvider: 'openai' });
    expect(requests('thread/resume')).toHaveLength(0);
    expect(events[0]).toMatchObject({ method: 'query/started', params: { thread: { forkedFromId: 'thread-kept' }, resumeFailure: null } });
    expect(requests('turn/start')[0]?.params).toMatchObject({
      threadId: events[0]?.method === 'query/started' && events[0].params.thread.id
    });
  });

  it('starts a new thread in place of one that no longer has the turn to go on from, when told to, and says why', async () => {
    const { prompt, events, done } = start(folder, {
      resume: 'thread-kept',
      resumeSessionAt: 'missing-1',
      startNewIfResumeFails: ['turnNotFound']
    });

    prompt.close();
    await done;

    expect(requests('thread/start')).toHaveLength(1);
    expect(events[0]).toMatchObject({ params: { resumeFailure: 'turnNotFound', resumeError: { method: 'thread/fork', code: -32600 } } });
  });

  it.each<[string, Partial<QueryOptions>, string]>([
    ['OpenAI', {}, 'openai'],
    ['its gateway', WITH_GATEWAY, 'gateway']
  ])('names %s as the provider to start and to resume with', async (_case, options, modelProvider) => {
    const started = start(folder, options);
    started.prompt.close();
    await started.done;
    const resumed = start(folder, { ...options, resume: 'thread-kept' });
    resumed.prompt.close();
    await resumed.done;

    expect(requests('thread/start')[0]?.params).toMatchObject({ modelProvider });
    expect(requests('thread/resume')[0]?.params).toMatchObject({ modelProvider });
  });

  it('reaches the model through the gateway it is given, without websockets', async () => {
    const { prompt, done } = start(folder, WITH_GATEWAY);

    prompt.close();
    await done;

    expect(entries()[0]?.args).toEqual(
      expect.arrayContaining([
        'model_provider="gateway"',
        'model_providers.gateway.name="Local proxy"',
        'model_providers.gateway.base_url="http://localhost:9000/openai/v1"',
        'model_providers.gateway.wire_api="responses"',
        'model_providers.gateway.requires_openai_auth=true',
        'model_providers.gateway.supports_websockets=false'
      ])
    );
  });

  it.each<[string, string, Partial<QueryOptions>, ResumeFailure]>([
    ['Codex no longer has', 'gone-1', {}, 'threadNotFound'],
    ['was made with another provider', 'moved-1', WITH_GATEWAY, 'providerChanged'],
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
    const { done } = start(folder, { ...WITH_GATEWAY, resume: 'moved-1', startNewIfResumeFails: ['threadNotFound'] });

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

  it('names the folders of skills it is given before it opens the thread', async () => {
    const { prompt, done } = start(folder, { skillRoots: ['/skills/a'], env: { PATH: process.env.PATH ?? '', FAKE_CODEX_LOG: log } });

    prompt.close();
    await done;

    expect(requests('skills/extraRoots/set')[0]?.params).toEqual({ extraRoots: ['/skills/a'] });
    expect(entries().map(({ method }) => method)).toEqual([
      undefined,
      'initialize',
      'initialized',
      'skills/extraRoots/set',
      'thread/start'
    ]);
  });

  it.each([
    ['a thread it starts what it has for one', {}, 'for a new thread'],
    ['a thread it resumes what it has for one', { resume: 'thread-kept' }, 'for a thread that goes on'],
    [
      'a thread it starts in place of one it cannot resume what it has for a new one',
      { resume: 'gone-1', startNewIfResumeFails: ['threadNotFound'] as const },
      'for a new thread'
    ]
  ])('tells %s, as its developer, once the thread is open', async (_case, options, text) => {
    const developerNotes = { started: 'for a new thread', resumed: 'for a thread that goes on' };
    const { prompt, done, events } = start(folder, {
      ...options,
      developerNotes,
      env: { PATH: process.env.PATH ?? '', FAKE_CODEX_LOG: log }
    });

    prompt.close();
    await done;

    const [started] = events;
    const threadId = started?.method === 'query/started' ? started.params.thread.id : undefined;
    expect(requests('thread/inject_items').map(({ params }) => params)).toEqual([
      { threadId, items: [{ type: 'message', role: 'developer', content: [{ type: 'input_text', text }] }] }
    ]);
    expect(entries().at(-1)?.method).toBe('thread/inject_items');
  });

  it('tells a thread nothing when it has nothing for one that is opened that way', async () => {
    const { prompt, done } = start(folder, {
      developerNotes: { resumed: 'for a thread that goes on' },
      env: { PATH: process.env.PATH ?? '', FAKE_CODEX_LOG: log }
    });

    prompt.close();
    await done;

    expect(requests('thread/inject_items')).toEqual([]);
  });

  it('gives Codex the settings as overrides, the permissions after, and only the environment it is given', async () => {
    vi.stubEnv('FAKE_CODEX_PROJECT', 'the machine’s');
    const config = { web_search: 'live', features: { apps: false } };
    const { prompt, done } = start(folder, {
      config,
      permissions: { privatePaths: ['/app/.env'] },
      env: { PATH: process.env.PATH ?? '', FAKE_CODEX_LOG: log, FAKE_CODEX_PROJECT: 'ABC', CODEX_HOME: '/codex/home' }
    });

    prompt.close();
    await done;

    const overrides = entries()[0]
      ?.args?.filter((arg) => arg !== '-c')
      .slice(1);
    expect(overrides?.slice(0, 3)).toEqual(['web_search="live"', 'features.apps=false', 'default_permissions="cortex"']);
    expect(overrides?.[3]).toContain('"/app/.env"="none"');
    expect(overrides?.slice(4)).toEqual(['permissions.cortex.network.enabled=false']);
    expect(entries()[0]).toMatchObject({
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
