import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from '../../src/logger.ts';
import type { AgentEvent, AgentProfile, AgentSession } from '../../src/models/agent.model.ts';
import { type CodexHarnessOptions, createCodexHarness, hasCodexCredentials } from '../../src/services/codex-agent.service.ts';

const profile: AgentProfile = { model: null, instructions: 'Be brief.' };

const FAKE_CODEX = fileURLToPath(import.meta.resolve('@cortex/codex-agent/fake-codex'));

interface LogEntry {
  kind: 'process' | 'request';
  args: string[];
  cwd: string;
  home: string;
  project?: string;
  anthropicKey?: string;
  codexKey?: string;
  method?: string;
  params: Record<string, unknown>;
}

/** Drives a session through `@cortex/codex-agent` and its fake `codex app-server`, keeping every event it gives. */
function follow(session: AgentSession) {
  const events: AgentEvent[] = [];
  void (async () => {
    for await (const event of session.events) {
      events.push(event);
    }
  })();
  const turnsEnded = (count: number) =>
    vi.waitFor(
      () => {
        expect(events.filter(({ type }) => type === 'turn_ended')).toHaveLength(count);
      },
      { timeout: 5000 }
    );
  return { events, turnsEnded };
}

describe('codex-agent.service', () => {
  let folder: string;
  let home: string;
  let log: string;
  const entries = () =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as LogEntry);
  /** Each `codex app-server` that was started, with what it was started with. */
  const processes = () => entries().filter(({ kind }) => kind === 'process');
  const requests = (method: string) => entries().filter((entry) => entry.method === method);

  /** Says something in a saved thread: what came of it. */
  const resume = async (threadId: string, options: Omit<CodexHarnessOptions, 'codexPath'> = {}) => {
    const tokensSoFar = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
    const session = createCodexHarness(home, { ...options, codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile,
      resumeFrom: { harness: 'codex', data: { threadId, tokensSoFar } }
    });
    const { events, turnsEnded } = follow(session);
    session.prompt('hi');
    await turnsEnded(1);
    session.close();
    return { events };
  };

  beforeEach(() => {
    folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'codex-test-')));
    home = path.join(folder, 'codex-home');
    log = path.join(folder, 'runs.jsonl');
    vi.stubEnv('FAKE_CODEX_LOG', log);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });

  it('runs each message as a turn of one Codex thread, in the workspace, sandboxed, with the app’s instructions', async () => {
    // Arrange
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { events, turnsEnded } = follow(session);

    // Act
    session.prompt('run ls');
    await turnsEnded(1);
    session.prompt('again');
    await turnsEnded(2);
    session.close();

    // Assert
    const [launched] = processes();
    const turns = requests('turn/start');
    const threadId = turns[0]?.params.threadId;
    expect(processes()).toHaveLength(1);
    expect(launched).toMatchObject({ cwd: folder });
    expect(launched?.args).toEqual(expect.arrayContaining(['app-server', 'default_permissions="cortex"', 'web_search="live"']));
    expect(requests('thread/start')[0]?.params).toEqual({
      cwd: folder,
      model: 'gpt-6.1-sol',
      modelProvider: 'openai',
      developerInstructions: 'Be brief.',
      approvalPolicy: 'never'
    });
    expect(turns.map(({ params }) => params.threadId)).toEqual([threadId, threadId]);
    expect(events).toMatchObject([
      { type: 'session_resumable', state: { harness: 'codex', data: { threadId } } },
      { type: 'turn_started' },
      { type: 'tool_started', toolName: 'bash', toolInput: { command: 'ls' } },
      { type: 'tool_finished', isError: false },
      { type: 'text_delta', text: 'You said:' },
      { type: 'text_delta', text: ' run ls' },
      { type: 'text', text: 'You said: run ls' },
      { type: 'session_resumable', state: { data: { threadId, tokensSoFar: { inputTokens: 100 } } } },
      { type: 'turn_ended', turn: { outcome: 'completed', inputTokens: 100, cachedInputTokens: 40, outputTokens: 5 } },
      { type: 'turn_started' },
      { type: 'text_delta' },
      { type: 'text_delta' },
      { type: 'text', text: 'You said: again' },
      { type: 'session_resumable', state: { data: { threadId, tokensSoFar: { inputTokens: 200 } } } },
      { type: 'turn_ended', turn: { outcome: 'completed', inputTokens: 100, cachedInputTokens: 40, outputTokens: 5 } }
    ]);
  });

  it('keeps the machine’s own Codex settings, connectors, plugins and skills out of the thread', async () => {
    // Arrange
    vi.stubEnv('CODEX_HOME', '/the/users/own');
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { turnsEnded } = follow(session);

    // Act
    session.prompt('hi');
    await turnsEnded(1);
    session.close();

    // Assert
    expect(processes()[0]?.home).toBe(home);
    expect(processes()[0]?.args).toEqual(
      expect.arrayContaining(['features.apps=false', 'features.plugins=false', 'skills.include_instructions=false'])
    );
  });

  it('gives the commands the websites they may reach, and no network without any, and keeps private files from them', async () => {
    const harness = createCodexHarness(home, { codexPath: FAKE_CODEX, privatePaths: ['/app/.env'] });
    for (const websites of [[], ['github.com', '*.github.com']]) {
      const session = harness.start({ place: { cwd: folder, variables: {}, websites }, profile });
      const { turnsEnded } = follow(session);
      session.prompt('hi');
      await turnsEnded(1);
      session.close();
    }

    const [offline, online] = processes();
    expect(offline?.args).toContain('permissions.cortex.network.enabled=false');
    expect(offline?.args.find((arg) => arg.startsWith('permissions.cortex.filesystem='))).toContain('"/app/.env"="none"');
    expect(online?.args).toContain('features.network_proxy.enabled=true');
    expect(online?.args).toContain('permissions.cortex.network.domains={"github.com"="allow","*.github.com"="allow"}');
  });

  it('keeps every key from the commands, and Claude’s from Codex itself', async () => {
    // Arrange
    vi.stubEnv('ANTHROPIC_API_KEY', 'not-for-codex');
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX, apiKey: 'sk-test' }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { turnsEnded } = follow(session);

    // Act
    session.prompt('hi');
    await turnsEnded(1);
    session.close();

    // Assert
    expect(processes()[0]).not.toHaveProperty('anthropicKey');
    expect(processes()[0]).not.toHaveProperty('codexKey');
    expect(processes()[0]?.args).toContain(
      'shell_environment_policy.exclude=["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY", "CODEX_API_KEY"]'
    );
  });

  it('gives Codex the variables of the environment, which replace the machine’s and not its home', async () => {
    // Arrange
    vi.stubEnv('FAKE_CODEX_PROJECT', 'the machine’s');
    const variables = { FAKE_CODEX_PROJECT: 'ABC', CODEX_HOME: '/elsewhere' };
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables, websites: [] },
      profile
    });
    const { turnsEnded } = follow(session);

    // Act
    session.prompt('hi');
    await turnsEnded(1);
    session.close();

    // Assert
    expect(processes()[0]).toMatchObject({ project: 'ABC', home });
  });

  it('runs each agent on the model it names', async () => {
    const harness = createCodexHarness(home, { codexPath: FAKE_CODEX });
    const session = harness.start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile: { model: 'gpt-x', instructions: 'Review code.' }
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    session.close();

    expect(requests('thread/start')[0]?.params).toMatchObject({ model: 'gpt-x', developerInstructions: 'Review code.' });
  });

  it('runs an agent that names no model on the default it is given', async () => {
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX, defaultModel: 'gpt-y' }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    session.close();

    expect(requests('thread/start')[0]?.params).toMatchObject({ model: 'gpt-y' });
  });

  it('logs Codex in with the key it is given, for this process alone', async () => {
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX, apiKey: 'sk-test' }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    session.close();

    expect(requests('account/login/start')[0]?.params).toEqual({ type: 'apiKey', apiKey: 'sk-test' });
    expect(processes()[0]?.args).toContain('cli_auth_credentials_store="ephemeral"');
  });

  it('reaches the model through the gateway it is given, without websockets', async () => {
    const gateway = { baseUrl: 'http://localhost:9000/openai/v1', name: 'Local proxy' };
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX, gateway }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    session.close();

    expect(requests('thread/start')[0]?.params).toMatchObject({ modelProvider: 'gateway' });
    expect(processes()[0]?.args).toEqual(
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

  it.each([
    ['a key', { apiKey: 'sk-test', hasLogin: false }, true],
    ['a saved login', { hasLogin: true }, true],
    ['neither', { hasLogin: false }, false],
    ['a key for a gateway', { apiKey: 'sk-test', baseUrl: 'http://localhost:9000/openai/v1', hasLogin: true }, true],
    ['only a saved login for a gateway, which would get its tokens', { baseUrl: 'http://localhost:9000/openai/v1', hasLogin: true }, false]
  ])('can log in or not with %s', (_case, credentials, expected) => {
    expect(hasCodexCredentials(credentials)).toBe(expected);
  });

  it('logs what Codex warns of in its configuration', async () => {
    vi.stubEnv('FAKE_CODEX_CONFIG_WARNING', 'Codex could not find bubblewrap on PATH.');
    const warn = vi.spyOn(logger, 'warn');
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    session.close();

    expect(warn).toHaveBeenCalledWith({ summary: 'Codex could not find bubblewrap on PATH.', details: null }, 'codex config warning');
  });

  it('continues a saved thread, on the provider it was made with', async () => {
    const { events } = await resume('thread-kept');

    expect(requests('thread/resume')[0]?.params).toMatchObject({ threadId: 'thread-kept', modelProvider: 'openai' });
    expect(requests('thread/start')).toHaveLength(0);
    expect(events.map(({ type }) => type)).not.toContain('session_reset');
  });

  it.each<[string, string, Omit<CodexHarnessOptions, 'codexPath'>]>([
    ['Codex no longer has', 'gone-1', {}],
    ['was made with OpenAI, and a gateway is set now', 'moved-1', { gateway: { baseUrl: 'http://localhost:9000/v1', name: 'Proxy' } }],
    ['was with a provider that is gone', 'stranded-1', {}]
  ])('answers in a new thread, saying so, when the saved one %s', async (_case, threadId, options) => {
    const { events } = await resume(threadId, options);

    expect(requests('thread/start')).toHaveLength(1);
    expect(events).toMatchObject([
      { type: 'session_reset' },
      { type: 'session_resumable' },
      { type: 'turn_started' },
      { type: 'text_delta' },
      { type: 'text_delta' },
      { type: 'text', text: 'You said: hi' },
      { type: 'session_resumable' },
      { type: 'turn_ended', turn: { outcome: 'completed' } }
    ]);
  });

  it('ends a stopped turn as stopped, and goes on with the next message', async () => {
    // Arrange
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { events, turnsEnded } = follow(session);
    session.prompt('hang');
    await vi.waitFor(() => {
      expect(events.map(({ type }) => type)).toContain('turn_started');
    });

    // Act
    await session.interrupt();
    await turnsEnded(1);
    session.prompt('next');
    await turnsEnded(2);
    session.close();

    // Assert
    expect(events.filter(({ type }) => type === 'turn_ended')).toMatchObject([
      { turn: { outcome: 'stopped' } },
      { turn: { outcome: 'completed' } }
    ]);
  });

  it.each([
    ['ends', 'hang on sleep'],
    ['cannot end', 'hang on stubborn sleep']
  ])('stops a turn whose command it %s, and says nothing more of it', async (_case, message) => {
    // Arrange
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { events, turnsEnded } = follow(session);
    session.prompt(message);
    await vi.waitFor(() => {
      expect(events.map(({ type }) => type)).toContain('tool_started');
    });

    // Act
    await session.interrupt();
    await turnsEnded(1);
    session.prompt('next');
    await turnsEnded(2);
    session.close();

    // Assert
    expect(requests('thread/backgroundTerminals/terminate')).toHaveLength(1);
    expect(events.filter(({ type }) => /^t(ool|urn)_/.test(type))).toMatchObject([
      { type: 'turn_started' },
      { type: 'tool_started' },
      { type: 'turn_ended', turn: { outcome: 'stopped' } },
      { type: 'turn_started' },
      { type: 'turn_ended', turn: { outcome: 'completed' } }
    ]);
  });

  it('stops a turn that was asked to stop before it began', async () => {
    // Arrange
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { events, turnsEnded } = follow(session);

    // Act
    session.prompt('hang');
    await session.interrupt();
    await turnsEnded(1);
    session.prompt('next');
    await turnsEnded(2);
    session.close();

    // Assert
    expect(events.filter(({ type }) => type === 'turn_ended')).toMatchObject([
      { turn: { outcome: 'stopped' } },
      { turn: { outcome: 'completed' } }
    ]);
  });

  // The message is one line to the app server, which can still be being written as the turn is stopped.
  it('survives a stop while Codex is still given a long message', async () => {
    // Arrange
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { events, turnsEnded } = follow(session);

    // Act
    session.prompt(`hang ${'long '.repeat(200_000)}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await session.interrupt();
    await turnsEnded(1);
    session.close();

    // Assert
    expect(events.at(-1)).toMatchObject({ type: 'turn_ended', turn: { outcome: 'stopped' } });
  });

  it('ends a failed turn once, and the session lives on', async () => {
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { events, turnsEnded } = follow(session);

    session.prompt('fail');
    await turnsEnded(1);
    session.prompt('next');
    await turnsEnded(2);
    session.close();

    expect(events.filter(({ type }) => type === 'turn_ended')).toMatchObject([
      { turn: { outcome: 'failed' } },
      { turn: { outcome: 'completed' } }
    ]);
  });

  it('ends the session, saying why, when Codex ends unasked', async () => {
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const iterator = session.events[Symbol.asyncIterator]();

    session.prompt('crash');
    const drained = (async () => {
      for (;;) {
        const { done } = await iterator.next();
        if (done === true) {
          return;
        }
      }
    })();

    await expect(drained).rejects.toThrow('Codex ended with code 3');
    session.close();
  });
});
