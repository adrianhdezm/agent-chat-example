// Runs the Codex that `@openai/codex` installed, with no key and no network, to keep what this package relies on true of it: the words
// of each reason a thread cannot be resumed, or resumed at a turn, that a thread is held to its model provider only when the resume
// names one, when a turn can be stopped or takes a message, and where it finds skills.
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppServer } from '../src/app-server.ts';
import { AsyncQueue } from '../src/async-queue.ts';
import { gatewayConfig } from '../src/gateway.ts';
import {
  type CodexConfigObject,
  type CodexEvent,
  type QueryOptions,
  checkSavedLogin,
  findCodex,
  query,
  toConfigOverrides
} from '../src/index.ts';

/** Nothing answers at its address. */
const gateway = { baseUrl: 'http://127.0.0.1:9/v1', name: 'Gateway' };
const WITH_GATEWAY = { apiKey: 'none', gateway };

describe('the Codex @openai/codex installed', { timeout: 30_000 }, () => {
  let home: string;
  let cwd: string;
  /** Codex with a home of its own, and nothing of this machine's settings or logins. */
  const env = () => ({ PATH: process.env.PATH ?? '', HOME: home, CODEX_HOME: home });

  beforeEach(() => {
    home = realpathSync(mkdtempSync(path.join(tmpdir(), 'real-codex-home-')));
    cwd = realpathSync(mkdtempSync(path.join(tmpdir(), 'real-codex-cwd-')));
  });
  // With no retry: each Codex has ended by then, as its query ends only once it has.
  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
    rmSync(cwd, { recursive: true, force: true });
  });

  /** The app server itself, with these settings, for what a query does not let happen. */
  async function withServer<T>(config: CodexConfigObject, use: (server: AppServer) => Promise<T>): Promise<T> {
    const { executablePath } = findCodex();
    const args = toConfigOverrides(config).flatMap((override) => ['-c', override]);
    const server = new AppServer({ executablePath, args, env: env(), cwd }, { notification: () => undefined, exit: () => undefined });
    try {
      await server.request('initialize', { clientInfo: { name: 'test', title: null, version: '0' }, capabilities: null });
      server.initialized();
      return await use(server);
    } finally {
      await server.close();
    }
  }

  /** A thread Codex keeps on disk, made with these settings. Naming it writes it, with no turn and so no model. */
  function savedThread(config: CodexConfigObject = {}): Promise<string> {
    return withServer(config, async (server) => {
      const { thread } = await server.request('thread/start', { cwd });
      await server.request('thread/name/set', { threadId: thread.id, name: 'test' });
      return thread.id;
    });
  }

  /** The first event of a query that starts no turn: the thread it opened. */
  async function opened(options: Partial<QueryOptions>): Promise<CodexEvent | undefined> {
    const prompt = new AsyncQueue<string>();
    prompt.close();
    const running = query({ prompt, options: { cwd, env: env(), ...options } });
    const events: CodexEvent[] = [];
    for await (const event of running) {
      events.push(event);
    }
    return events[0];
  }

  it('is the version the package pins', () => {
    const pinned: unknown = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf8'));
    const version = execFileSync(findCodex().executablePath, ['--version'], { encoding: 'utf8' });

    expect(pinned).toMatchObject({ dependencies: { '@openai/codex': version.replace('codex-cli', '').trim() } });
  });

  it('resumes a thread it keeps, on the provider it was made with', async () => {
    const threadId = await savedThread();

    const started = await opened({ resume: threadId });

    expect(started).toMatchObject({ params: { thread: { id: threadId, modelProvider: 'openai' }, resumeFailure: null } });
  });

  it('says it no longer has a thread', async () => {
    const started = await opened({ resume: '00000000-0000-4000-8000-000000000000', startNewIfResumeFails: ['threadNotFound'] });

    expect(started).toMatchObject({ params: { resumeFailure: 'threadNotFound' } });
  });

  it('says a thread has not the turn to go on from', async () => {
    const threadId = await savedThread();

    const started = await opened({ resume: threadId, resumeSessionAt: 'no-such-turn', startNewIfResumeFails: ['turnNotFound'] });

    expect(started).toMatchObject({ params: { resumeFailure: 'turnNotFound' } });
  });

  it('holds a thread to its provider when the resume names another', async () => {
    const threadId = await savedThread();

    const started = await opened({ ...WITH_GATEWAY, resume: threadId, startNewIfResumeFails: ['providerChanged'] });

    expect(started).toMatchObject({ params: { resumeFailure: 'providerChanged', thread: { modelProvider: 'gateway' } } });
  });

  it('goes on with the thread’s own provider when the resume names none, whatever is configured', async () => {
    const threadId = await savedThread();

    const { thread } = await withServer(gatewayConfig(gateway), (server) => server.request('thread/resume', { threadId }));

    // Why the package names the provider: unnamed, a thread made with OpenAI goes on with OpenAI under a gateway.
    expect(thread).toMatchObject({ id: threadId, modelProvider: 'openai' });
  });

  // Codex refuses to interrupt a turn between the answer to its start and its `turn/started`.
  // What the harness machine relies on: it holds a stop back until it reads the turn's start, then asks.
  it('stops a turn from its turn/started on, each time', async () => {
    const prompt = new AsyncQueue<string>();
    const running = query({ prompt, options: { cwd, env: env(), ...WITH_GATEWAY } });
    const statuses: string[] = [];

    prompt.push('hi');
    for await (const event of running) {
      if (event.method === 'turn/started') {
        await running.interrupt();
      }
      if (event.method === 'turn/completed') {
        statuses.push(event.params.turn.status);
        if (statuses.length === 3) {
          prompt.close();
        } else {
          prompt.push('hi');
        }
      }
    }

    expect(statuses).toEqual(['interrupted', 'interrupted', 'interrupted']);
  });

  // What the query relies on to give a turn under way a message that comes during it, and to start a turn with one that comes after.
  it('takes a message into a turn from its turn/started on, and says so as an item of it', async () => {
    const prompt = new AsyncQueue<string>();
    const running = query({ prompt, options: { cwd, env: env(), ...WITH_GATEWAY } });
    const said: { turnId: string; text: string }[] = [];
    const ended: string[] = [];

    prompt.push('hi');
    for await (const event of running) {
      if (event.method === 'turn/started') {
        prompt.push('and this');
      }
      if (event.method === 'item/completed' && event.params.item.type === 'userMessage') {
        const text = event.params.item.content.map((part) => (part.type === 'text' ? part.text : '')).join('');
        said.push({ turnId: event.params.turnId, text });
        if (said.length === 2) {
          await running.interrupt();
        }
      }
      if (event.method === 'turn/completed') {
        ended.push(event.params.turn.id);
        prompt.close();
      }
    }

    expect(said).toEqual([
      { turnId: ended[0], text: 'hi' },
      { turnId: ended[0], text: 'and this' }
    ]);
    expect(ended).toHaveLength(1);
  });

  it('refuses a message for a turn that is not under way, in words of its own', async () => {
    const refusal = await withServer({}, async (server) => {
      const { thread } = await server.request('thread/start', { cwd });
      return server.request('turn/steer', { threadId: thread.id, input: [], expectedTurnId: 'no-such-turn' }).catch((err: unknown) => err);
    });

    expect(refusal).toBeInstanceOf(Error);
    expect(String(refusal)).toContain('CodexRpcError: turn/steer: no active turn to steer');
  });

  // What `skillRoots` relies on: a skill is a folder with a `SKILL.md` in a folder Codex is told of. Its own skills, which it writes to
  // its home as it starts, and those in the home folder are there besides.
  it('finds the skills in a folder it is told of, beside its own and the home folder’s', async () => {
    const write = (root: string, name: string): string => {
      mkdirSync(path.join(root, name), { recursive: true });
      writeFileSync(path.join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: "What ${name} does."\n---\n\nDo it.\n`);
      return path.join(root, name, 'SKILL.md');
    };
    const given = write(path.join(cwd, 'given'), 'release-notes');
    const ofHome = write(path.join(home, '.agents', 'skills'), 'machine-skill');

    const skills = await withServer({}, async (server) => {
      await server.request('skills/extraRoots/set', { extraRoots: [path.join(cwd, 'given')] });
      const { data } = await server.request('skills/list', { cwds: [cwd], forceReload: true });
      return data.flatMap((entry) => entry.skills);
    });

    expect(skills.find(({ name }) => name === 'release-notes')).toMatchObject({
      path: given,
      enabled: true,
      description: 'What release-notes does.'
    });
    expect(skills.find(({ name }) => name === 'machine-skill')).toMatchObject({ path: ofHome, enabled: true });
    expect(skills.some(({ scope }) => scope === 'system')).toBe(true);
  });

  // What `developerNotes` relies on: a thread takes an item of the Responses API for what its model is given, also once it is resumed.
  it('takes a message of its developer for a thread it started, and for one it resumes', async () => {
    const item = { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'A note.' }] };
    const threadId = await savedThread();

    const answers = await withServer({}, async (server) => {
      const { thread } = await server.request('thread/start', { cwd });
      const started = await server.request('thread/inject_items', { threadId: thread.id, items: [item] });
      await server.request('thread/resume', { threadId });
      return [started, await server.request('thread/inject_items', { threadId, items: [item] })];
    });

    expect(answers).toEqual([{}, {}]);
  });

  // The words `checkSavedLogin` reads: a login that is no good and a lost connection have the same code.
  describe('of a saved login', () => {
    const DAY_S = 24 * 60 * 60;
    let openai: Server | undefined;
    afterEach(() => {
      openai?.close();
      openai?.closeAllConnections();
      openai = undefined;
    });

    const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

    /** What `codex login` keeps for a ChatGPT plan. */
    function saveLogin(): void {
      const plan = { chatgpt_plan_type: 'plus', chatgpt_account_id: 'an-account', chatgpt_user_id: 'a-user' };
      const claims = { exp: Math.floor(Date.now() / 1000) + DAY_S, email: 'me@example.com', 'https://api.openai.com/auth': plan };
      const token = `${encoded({ alg: 'none' })}.${encoded(claims)}.x`;
      const tokens = { id_token: token, access_token: token, refresh_token: 'refresh', account_id: 'an-account' };
      const login = { auth_mode: 'chatgpt', OPENAI_API_KEY: null, tokens, last_refresh: new Date().toISOString() };
      writeFileSync(path.join(home, 'auth.json'), JSON.stringify(login));
    }

    /** What the check says of it, with an OpenAI that answers everything with one status, or none that answers. */
    async function check(status?: number): Promise<string> {
      let url = 'http://127.0.0.1:9';
      if (status !== undefined) {
        const answer = { plan_type: 'plus', user_id: 'a-user', account_id: 'an-account', email: 'me@example.com', rate_limit: null };
        openai = createServer((_req, res) => {
          res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(status === 200 ? answer : {}));
        }).listen(0, '127.0.0.1');
        await once(openai, 'listening');
        url = `http://127.0.0.1:${String((openai.address() as AddressInfo).port)}`;
      }
      return checkSavedLogin({
        cwd: home,
        env: { ...env(), CODEX_REFRESH_TOKEN_URL_OVERRIDE: `${url}/oauth/token` },
        config: { chatgpt_base_url: url, features: { apps: false, plugins: false } }
      });
    }

    it.each([
      ['accepted', 200],
      ['refused', 401],
      ['unknown', 500],
      ['unknown', undefined]
    ])('says it is %s when OpenAI answers %s', async (expected, status) => {
      saveLogin();

      expect(await check(status)).toBe(expected);
    });

    it('says one it cannot read is refused', async () => {
      writeFileSync(path.join(home, 'auth.json'), 'not a login');

      expect(await check()).toBe('refused');
    });

    it('ends early when told to', async () => {
      saveLogin();

      expect(await checkSavedLogin({ cwd: home, env: env() }, AbortSignal.abort())).toBe('unknown');
    });
  });

  it('says a thread’s provider is no longer configured', async () => {
    const threadId = await savedThread(gatewayConfig(gateway));

    const started = await opened({ resume: threadId, startNewIfResumeFails: ['providerGone'] });

    expect(started).toMatchObject({ params: { resumeFailure: 'providerGone' } });
  });
});
