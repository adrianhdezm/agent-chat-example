import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CodexHarness } from '../../../../../src/harness/adapters/codex/codex-harness.ts';
import type { CodexHarnessOptions } from '../../../../../src/harness/adapters/codex/codex-options.ts';
import type { AgentProfile, HarnessEvent, HarnessSession, JsonValue } from '../../../../../src/harness/harness.interface.ts';
import { logger } from '../../../../../src/platform/logger.ts';

const profile: AgentProfile = { model: null, effort: null, instructions: 'Be brief.', skills: [] };

const FAKE_CODEX = fileURLToPath(import.meta.resolve('@cortex/codex-agent/fake-codex'));

interface LogEntry {
  kind: 'process' | 'request';
  args: string[];
  cwd: string;
  home: string;
  anthropicKey?: string;
  codexKey?: string;
  method?: string;
  params: Record<string, unknown>;
}

/** Drives a session through `@cortex/codex-agent` and its fake `codex app-server`, keeping every event it gives. */
function follow(session: HarnessSession) {
  const events: HarnessEvent[] = [];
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

describe('codex-harness', () => {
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
    const session = new CodexHarness(home, { ...options, codexPath: FAKE_CODEX }).start({
      cwd: folder,
      profile,
      resumeFrom: { harness: 'codex', data: { threadId, tokensSoFar } }
    });
    const { events, turnsEnded } = follow(session);
    session.prompt('hi');
    await turnsEnded(1);
    await session.close();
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
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({
      cwd: folder,
      profile
    });
    const { events, turnsEnded } = follow(session);

    // Act
    session.prompt('run ls');
    await turnsEnded(1);
    session.prompt('again');
    await turnsEnded(2);
    await session.close();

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
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({
      cwd: folder,
      profile
    });
    const { turnsEnded } = follow(session);

    // Act
    session.prompt('hi');
    await turnsEnded(1);
    await session.close();

    // Assert
    expect(processes()[0]?.home).toBe(home);
    expect(processes()[0]?.args).toEqual(
      expect.arrayContaining(['features.apps=false', 'features.plugins=false', 'skills.include_instructions=false'])
    );
  });

  it('gives the commands no network, and keeps private files from them', async () => {
    const harness = new CodexHarness(home, { codexPath: FAKE_CODEX, privatePaths: ['/app/.env'] });
    const session = harness.start({ cwd: folder, profile });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    await session.close();

    const args = processes()[0]?.args;
    expect(args).toContain('permissions.cortex.network.enabled=false');
    expect(args?.find((arg) => arg.startsWith('permissions.cortex.filesystem='))).toContain('"/app/.env"="none"');
  });

  it('keeps every key from the commands, and Claude’s from Codex itself', async () => {
    // Arrange
    vi.stubEnv('ANTHROPIC_API_KEY', 'not-for-codex');
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX, apiKey: 'sk-test' }).start({
      cwd: folder,
      profile
    });
    const { turnsEnded } = follow(session);

    // Act
    session.prompt('hi');
    await turnsEnded(1);
    await session.close();

    // Assert
    expect(processes()[0]).not.toHaveProperty('anthropicKey');
    expect(processes()[0]).not.toHaveProperty('codexKey');
    expect(processes()[0]?.args).toContain(
      'shell_environment_policy.exclude=["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY", "CODEX_API_KEY"]'
    );
  });

  it('runs each agent on the model it names', async () => {
    const harness = new CodexHarness(home, { codexPath: FAKE_CODEX });
    const session = harness.start({
      cwd: folder,
      profile: { model: 'gpt-6.2-sol', effort: null, instructions: 'Review code.', skills: [] }
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    await session.close();

    expect(requests('thread/start')[0]?.params).toMatchObject({ model: 'gpt-6.2-sol', developerInstructions: 'Review code.' });
  });

  it('runs an agent that names no model on the default it is given', async () => {
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX, defaultModel: 'gpt-6-luna' }).start({
      cwd: folder,
      profile
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    await session.close();

    expect(requests('thread/start')[0]?.params).toMatchObject({ model: 'gpt-6-luna' });
  });

  it('has a message name a skill of the agent as Codex does, and gives Codex the folder of the skills first', async () => {
    // Arrange
    const harness = new CodexHarness(home, { codexPath: FAKE_CODEX });
    const skills = [{ name: 'release-notes', description: 'Writes release notes.' }];
    const session = harness.start({ cwd: folder, profile: { ...profile, skills }, skillsFolder: '/skills/a/cortex' });
    const { turnsEnded } = follow(session);

    // Act
    session.prompt('Please use /release-notes, not /deploy');
    await turnsEnded(1);
    await session.close();

    // Assert
    expect(requests('skills/extraRoots/set')[0]?.params).toEqual({ extraRoots: ['/skills/a/cortex/skills'] });
    expect(requests('turn/start')[0]?.params).toMatchObject({ input: [{ type: 'text', text: 'Please use $release-notes, not /deploy' }] });
  });

  it('gives Codex a message with a slash as it was typed, for an agent without skills', async () => {
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({ cwd: folder, profile });
    const { turnsEnded } = follow(session);

    session.prompt('/release-notes for v2');
    await turnsEnded(1);
    await session.close();

    expect(requests('skills/extraRoots/set')).toEqual([]);
    expect(requests('turn/start')[0]?.params).toMatchObject({ input: [{ type: 'text', text: '/release-notes for v2' }] });
  });

  it('logs Codex in with the key it is given, for this process alone', async () => {
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX, apiKey: 'sk-test' }).start({
      cwd: folder,
      profile
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    await session.close();

    expect(requests('account/login/start')[0]?.params).toEqual({ type: 'apiKey', apiKey: 'sk-test' });
    expect(processes()[0]?.args).toContain('cli_auth_credentials_store="ephemeral"');
  });

  it('reaches the model through the gateway it is given', async () => {
    const gateway = { baseUrl: 'http://localhost:9000/openai/v1', name: 'Local proxy' };
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX, apiKey: 'sk-test', gateway }).start({
      cwd: folder,
      profile
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    await session.close();

    expect(requests('thread/start')[0]?.params).toMatchObject({ modelProvider: 'gateway' });
    expect(processes()[0]?.args).toContain('model_providers.gateway.base_url="http://localhost:9000/openai/v1"');
  });

  it('logs what Codex warns of in its configuration', async () => {
    vi.stubEnv('FAKE_CODEX_CONFIG_WARNING', 'Codex could not find bubblewrap on PATH.');
    const warn = vi.spyOn(logger, 'warn');
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({
      cwd: folder,
      profile
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    await session.close();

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
    [
      'was made with OpenAI, and a gateway is set now',
      'moved-1',
      { apiKey: 'sk-test', gateway: { baseUrl: 'http://localhost:9000/v1', name: 'Proxy' } }
    ],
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

  describe('a session that goes back to an earlier time of the thread it continues', () => {
    const tokens = (inputTokens: number) => ({ inputTokens, cachedInputTokens: 0, outputTokens: 0 });
    /** Says something in a saved thread that was rewound to what it gave then: what came of it. */
    const rewind = async (before: JsonValue) => {
      const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({
        cwd: folder,
        profile,
        resumeFrom: { harness: 'codex', data: { threadId: 'thread-kept', tokensSoFar: tokens(300), lastTurnId: 'turn-3' } },
        rewindTo: { harness: 'codex', data: before }
      });
      const { events, turnsEnded } = follow(session);
      session.prompt('hi');
      await turnsEnded(1);
      await session.close();
      return { events };
    };

    it('runs a fork of that thread which ends with the turn that was its last then, and counts its tokens from there', async () => {
      const { events } = await rewind({ threadId: 'thread-older', tokensSoFar: tokens(100), lastTurnId: 'turn-1' });

      expect(requests('thread/fork')[0]?.params).toMatchObject({ threadId: 'thread-kept', lastTurnId: 'turn-1', modelProvider: 'openai' });
      expect(requests('thread/resume')).toHaveLength(0);
      const fork = requests('turn/start')[0]?.params.threadId;
      expect(fork).not.toBe('thread-kept');
      expect(events.filter(({ type }) => type === 'session_resumable')).toMatchObject([
        { state: { data: { threadId: fork, tokensSoFar: tokens(100), lastTurnId: 'turn-1' } } },
        { state: { data: { threadId: fork } } }
      ]);
      expect(events.map(({ type }) => type)).not.toContain('session_reset');
    });

    it.each([
      ['Codex has not that turn of the thread', { threadId: 'thread-kept', tokensSoFar: tokens(100), lastTurnId: 'missing-1' }],
      ['nothing says which turn it was', { threadId: 'thread-kept', tokensSoFar: tokens(100) }]
    ])('answers in a new thread, saying so, when %s', async (_case, before) => {
      const { events } = await rewind(before);

      expect(requests('thread/start')).toHaveLength(1);
      expect(events.slice(0, 2)).toMatchObject([
        { type: 'session_reset' },
        { type: 'session_resumable', state: { data: { tokensSoFar: tokens(0) } } }
      ]);
      expect(events.at(-1)).toMatchObject({ type: 'turn_ended', turn: { outcome: 'completed' } });
    });
  });

  // What every session does about a stop is in harness-session.test.ts and harness.actor.test.ts; these are what Codex leaves running.
  it.each([
    ['ends', 'hang on sleep'],
    ['cannot end', 'hang on stubborn sleep']
  ])('stops a turn whose command it %s, and says nothing more of it', async (_case, message) => {
    // Arrange
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({
      cwd: folder,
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
    await session.close();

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

  // The message is one line to the app server, which can still be being written as a stop is asked for.
  it('survives a stop while Codex is still given a long message, and stops the turn once it has begun', async () => {
    // Arrange
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({
      cwd: folder,
      profile
    });
    const { events, turnsEnded } = follow(session);

    // Act
    session.prompt(`hang ${'long '.repeat(200_000)}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await session.interrupt();
    await vi.waitFor(() => {
      expect(events.map(({ type }) => type)).toContain('turn_started');
    });
    await session.interrupt();
    await turnsEnded(1);
    await session.close();

    // Assert
    expect(events.at(-1)).toMatchObject({ type: 'turn_ended', turn: { outcome: 'stopped' } });
  });

  it('ends a failed turn once, and the session lives on', async () => {
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({
      cwd: folder,
      profile
    });
    const { events, turnsEnded } = follow(session);

    session.prompt('fail');
    await turnsEnded(1);
    session.prompt('next');
    await turnsEnded(2);
    await session.close();

    expect(events.filter(({ type }) => type === 'turn_ended')).toMatchObject([
      { turn: { outcome: 'failed' } },
      { turn: { outcome: 'completed' } }
    ]);
  });

  it('ends the session, saying why, when Codex ends unasked', async () => {
    const session = new CodexHarness(home, { codexPath: FAKE_CODEX }).start({
      cwd: folder,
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
    await session.close();
  });
});
