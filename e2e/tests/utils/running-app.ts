import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, globSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = path.resolve(import.meta.dirname, '../../..');

/** All the server gets of this process's environment: no key, and nothing of a Claude Code or Codex that runs the tests. */
const INHERITED = ['PATH', 'HOME', 'USER', 'SHELL', 'TMPDIR', 'LANG'];

const START_MS = 15_000;

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}

/** The built app, run by its own server as in production, with everything it keeps in `folder`. */
export class RunningApp {
  readonly url: string;
  readonly #folder: string;
  readonly #env: Record<string, string>;
  #server: ChildProcess | undefined;
  #log = '';

  private constructor(folder: string, modelsUrl: string, port: number) {
    this.url = `http://localhost:${String(port)}`;
    this.#folder = folder;
    const inherited = INHERITED.flatMap((name) => (process.env[name] === undefined ? [] : [[name, process.env[name]] as const]));
    this.#env = {
      ...Object.fromEntries(inherited),
      // First, for a program that a test has in place of the real one.
      PATH: `${path.join(folder, 'bin')}:${process.env.PATH ?? ''}`,
      NODE_ENV: 'production',
      PORT: String(port),
      DATABASE_URL: path.join(folder, 'cortex.db'),
      WORKSPACE_DIR: path.join(folder, 'workspace'),
      CORTEX_HOME: path.join(folder, 'cortex-home'),
      CLAUDE_CONFIG_DIR: path.join(folder, 'claude'),
      CODEX_HOME: path.join(folder, 'codex'),
      GH_CONFIG_DIR: path.join(folder, 'gh'),
      ANTHROPIC_API_KEY: 'not-a-key',
      ANTHROPIC_BASE_URL: modelsUrl,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      OPENAI_API_KEY: 'not-a-key',
      CODEX_BASE_URL: `${modelsUrl}/v1`
    };
  }

  static async create(folder: string, modelsUrl: string): Promise<RunningApp> {
    if (!existsSync(path.join(ROOT, 'apps/web/dist/index.html'))) {
      throw new Error('The web client is not built: run the tests with pnpm test:e2e from the root, which builds it');
    }
    // Where the GitHub CLI would have a login.
    mkdirSync(path.join(folder, 'gh'), { recursive: true });
    writeFileSync(path.join(folder, 'gh/hosts.yml'), 'oauth_token: not-a-token');
    const port = await freePort();
    const app = new RunningApp(folder, modelsUrl, port);
    await app.start();
    return app;
  }

  /** What the server has logged, for a test that fails. */
  get log(): string {
    return this.#log;
  }

  /** Starts the server, with a key for each agent unless told otherwise. */
  async start({ withKeys = true } = {}): Promise<void> {
    // Codex sends a gateway only a key, never what it is logged in with: without one, neither is there.
    const { ANTHROPIC_API_KEY: _claude, OPENAI_API_KEY: _codex, CODEX_BASE_URL: _gateway, ...withoutKeys } = this.#env;
    const server = spawn(process.execPath, ['src/main.ts'], {
      cwd: path.join(ROOT, 'apps/server'),
      env: withKeys ? this.#env : withoutKeys
    });
    this.#server = server;
    for (const output of [server.stdout, server.stderr]) {
      output.on('data', (chunk: Buffer) => {
        this.#log += chunk.toString('utf8');
      });
    }
    const deadline = Date.now() + START_MS;
    while (!(await this.#isUp())) {
      if (server.exitCode !== null || Date.now() > deadline) {
        server.kill();
        throw new Error(`The server did not start:\n${this.#log}`);
      }
      await sleep(50);
    }
  }

  async stop(): Promise<void> {
    const server = this.#server;
    if (server?.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
  }

  /** Has the server find a program of the test's by the name of a real one, as a script for a shell. */
  addProgram(name: string, script: string): void {
    const file = path.join(this.#folder, 'bin', name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `#!/bin/sh\n${script}`, { mode: 0o755 });
  }

  /** Puts a login where `codex login` leaves it. */
  logInCodex(): void {
    writeFileSync(this.#codexLogin, JSON.stringify({ OPENAI_API_KEY: 'not-a-key' }));
  }

  logOutCodex(): void {
    rmSync(this.#codexLogin, { force: true });
  }

  /** What a command wrote to a file in the folder of its thread, wherever that is; nothing while there is no such file. */
  readFromThread(fileName: string): string {
    const [file] = globSync(path.join(this.#folder, 'workspace/*', fileName));
    return file === undefined ? '' : readFileSync(file, 'utf8');
  }

  /** The files of all the app keeps that have the text in them, whatever else they hold. */
  filesWith(text: string): string[] {
    // Not with `globSync`, whose `**` passes over the folders that begin with a dot.
    const files = readdirSync(this.#folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    return files.map(({ parentPath, name }) => path.join(parentPath, name)).filter((file) => readFileSync(file).includes(text));
  }

  /** The command line of each process the server has started, with its environment too when asked. */
  processes({ withEnvironment = false } = {}): string[] {
    const options = [withEnvironment ? 'axeww' : 'axww', '-o', 'pid=,ppid=,command='];
    const listed = execFileSync('ps', options, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const rows = listed.split('\n').flatMap((line) => {
      const [, pid, parent, command = ''] = /^\s*(\d+)\s+(\d+)\s(.*)$/.exec(line) ?? [];
      return pid === undefined ? [] : [{ pid, parent, command }];
    });
    const started = new Set([String(this.#server?.pid)]);
    // A process can be listed before the one that started it.
    for (const _generation of rows) {
      const found = rows.filter(({ pid, parent = '' }) => started.has(parent) && !started.has(pid));
      if (found.length === 0) {
        break;
      }
      for (const { pid } of found) {
        started.add(pid);
      }
    }
    return rows.filter(({ pid }) => started.has(pid)).map(({ command }) => command);
  }

  get #codexLogin(): string {
    return path.join(this.#folder, 'codex/auth.json');
  }

  async #isUp(): Promise<boolean> {
    try {
      const { ok } = await fetch(`${this.url}/health`);
      return ok;
    } catch {
      return false;
    }
  }
}
