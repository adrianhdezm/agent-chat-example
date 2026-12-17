import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentEvent, AgentProfile, AgentSession } from '../../src/models/agent.model.ts';
import { createCodexHarness } from '../../src/services/codex-agent.service.ts';

const profile: AgentProfile = { model: null, instructions: 'Be brief.' };

const FAKE_CODEX = path.resolve(import.meta.dirname, '../fixtures/fake-codex');

/** Drives a session through the real SDK and a fake `codex`, keeping every event it gives. */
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
  const runs = () =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { args: string[]; prompt: string; apiKey?: string; home: string });

  /** Says something in a saved thread: what came of it, and how Codex was run last. */
  const resume = async (threadId: string) => {
    const tokensSoFar = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile,
      resumeFrom: { harness: 'codex', data: { threadId, tokensSoFar } }
    });
    const { events, turnsEnded } = follow(session);
    session.prompt('hi');
    await turnsEnded(1);
    session.close();
    return { events, args: runs().at(-1)?.args ?? [] };
  };

  beforeEach(() => {
    folder = mkdtempSync(path.join(tmpdir(), 'codex-test-'));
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
    const [first, second] = runs();
    const threadId = second?.args.at(-1);
    expect(first?.args).toEqual(expect.arrayContaining(['--cd', folder, '--skip-git-repo-check', 'default_permissions="cortex"']));
    expect(first?.args).toContain('developer_instructions="Be brief."');
    expect(first?.args).toEqual(expect.arrayContaining(['--model', 'gpt-6.1-sol']));
    expect(second?.args.slice(-2)).toEqual(['resume', threadId]);
    expect(events).toMatchObject([
      { type: 'session_resumable', state: { harness: 'codex', data: { threadId } } },
      { type: 'turn_started' },
      { type: 'tool_started', toolName: 'bash', toolInput: { command: 'ls' } },
      { type: 'tool_finished', isError: false },
      { type: 'text', text: 'You said: run ls' },
      { type: 'session_resumable', state: { data: { threadId, tokensSoFar: { inputTokens: 100 } } } },
      { type: 'turn_ended', turn: { outcome: 'completed', inputTokens: 100, cachedInputTokens: 40, outputTokens: 5 } },
      { type: 'turn_started' },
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
    expect(runs()[0]?.home).toBe(home);
    expect(runs()[0]?.args).toEqual(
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

    const [offline, online] = runs();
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
    expect(runs()[0]).toMatchObject({ apiKey: 'sk-test' });
    expect(runs()[0]).not.toHaveProperty('anthropicKey');
    expect(runs()[0]?.args).toContain(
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
    expect(runs()[0]).toMatchObject({ project: 'ABC', home });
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

    expect(runs()[0]?.args).toEqual(expect.arrayContaining(['--model', 'gpt-x', 'developer_instructions="Review code."']));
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

    expect(runs()[0]?.args).toEqual(expect.arrayContaining(['--model', 'gpt-y']));
  });

  it('gives Codex the key it is given as the one it reads', async () => {
    const session = createCodexHarness(home, { codexPath: FAKE_CODEX, apiKey: 'sk-test' }).start({
      place: { cwd: folder, variables: {}, websites: [] },
      profile
    });
    const { turnsEnded } = follow(session);

    session.prompt('hi');
    await turnsEnded(1);
    session.close();

    expect(runs()[0]?.apiKey).toBe('sk-test');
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

    expect(runs()[0]?.args).toEqual(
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

  it('continues a saved thread', async () => {
    const { events, args } = await resume('thread-kept');

    expect(args.slice(-2)).toEqual(['resume', 'thread-kept']);
    expect(events.map(({ type }) => type)).not.toContain('session_reset');
  });

  it.each([
    ['Codex no longer has', 'gone-1'],
    ['was with another provider', 'moved-1'],
    ['was with a provider that is gone', 'stranded-1']
  ])('answers in a new thread, saying so, when the saved one %s', async (_case, threadId) => {
    const { events, args } = await resume(threadId);

    expect(args).not.toContain('resume');
    expect(events).toMatchObject([
      { type: 'session_reset' },
      { type: 'session_resumable' },
      { type: 'turn_started' },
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

  // The SDK does not handle the error of writing to a process that has ended, which would end the server.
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
});
